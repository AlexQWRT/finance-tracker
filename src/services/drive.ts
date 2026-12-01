import { db } from "@/db/db";
import {
  exportBackup,
  importBackup,
  validateBackup,
  type ConflictSummary,
} from "./backup";

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
const SCOPE = "https://www.googleapis.com/auth/drive.file";
const FOLDER_MIME = "application/vnd.google-apps.folder";
const BACKUP_MIME = "application/json";
const FILE_NAME_PREFIX = "finance-tracker-backup";

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

// Google Identity Services is loaded lazily so the app works fully offline
// until the user actually tries to sync.
declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (resp: TokenResponse) => void;
          }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
        };
      };
    };
  }
}

let accessToken: string | null = null;
let tokenExpiry = 0;
let gisPromise: Promise<void> | null = null;

function loadGis(): Promise<void> {
  if (window.google?.accounts) return Promise.resolve();
  if (gisPromise) return gisPromise;
  gisPromise = new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => {
      gisPromise = null;
      reject(new Error("drive.gisLoadFailed"));
    };
    document.head.appendChild(s);
  });
  return gisPromise;
}

export function isDriveConfigured(): boolean {
  return Boolean(CLIENT_ID);
}

/** Obtain an access token (or return a cached one). Throws with an i18n key. */
export async function authorizeDrive(interactive = true): Promise<string> {
  if (!CLIENT_ID) throw new Error("drive.notConfigured");
  if (accessToken && Date.now() < tokenExpiry) return accessToken;

  await loadGis();

  return new Promise<string>((resolve, reject) => {
    const client = window.google!.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPE,
      callback: (resp) => {
        if (resp.error) {
          accessToken = null;
          const code =
            resp.error === "popup_closed_by_user" ||
            resp.error === "user_cancelled"
              ? "drive.cancelled"
              : "drive.authFailed";
          reject(new Error(code));
          return;
        }
        accessToken = resp.access_token ?? null;
        tokenExpiry = Date.now() + ((resp.expires_in ?? 3600) - 60) * 1000;
        resolve(accessToken!);
      },
    });
    client.requestAccessToken({ prompt: interactive ? "consent" : "" });
  });
}

async function driveFetch(path: string, init?: RequestInit): Promise<Response> {
  const token = await authorizeDrive(false);
  const res = await fetch(`https://www.googleapis.com/drive/v3/${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    if (res.status === 401) {
      accessToken = null;
      throw new Error("drive.unauthorized");
    }
    throw new Error(`drive.requestFailed:${res.status}`);
  }
  return res;
}

function buildMultipart(
  boundary: string,
  metadata: Record<string, unknown>,
  content: string,
  mimeType: string
): string {
  const parts = [
    `--${boundary}`,
    "Content-Type: application/json; charset=UTF-8",
    "",
    JSON.stringify(metadata),
    `--${boundary}`,
    `Content-Type: ${mimeType}`,
    "",
    content,
    `--${boundary}--`,
  ];
  return parts.join("\r\n");
}

// ---------------------------------------------------------------------------
// Folder selection (PLAN.md §5.8)
// ---------------------------------------------------------------------------

export interface DriveFolder {
  id: string;
  name: string;
}

export async function getDriveFolderId(): Promise<string | null> {
  const meta = await db.syncMeta.get("driveFolderId");
  return typeof meta?.value === "string" ? meta.value : null;
}

export async function setDriveFolderId(folderId: string): Promise<void> {
  await db.syncMeta.put({
    key: "driveFolderId",
    value: folderId,
    updatedAt: new Date().toISOString(),
  });
}

/** List subfolders of a given folder (defaults to the Drive root). */
export async function listFolders(parentId?: string): Promise<DriveFolder[]> {
  const q =
    `mimeType='${FOLDER_MIME}' and trashed=false and ` +
    (parentId ? `'${parentId}' in parents` : `'root' in parents`);
  const res = await driveFetch(
    `files?q=${encodeURIComponent(q)}&orderBy=name&pageSize=100&fields=files(id,name)`
  );
  const data = (await res.json()) as { files?: DriveFolder[] };
  return data.files ?? [];
}

// ---------------------------------------------------------------------------
// Upload / download (PLAN.md §5.8)
// ---------------------------------------------------------------------------

export interface DriveBackupFile {
  id: string;
  name: string;
  modifiedTime?: string;
}

/** Serialize a snapshot and upload it to the chosen folder. Returns the name. */
export async function uploadBackup(): Promise<string> {
  const backup = await exportBackup();
  const folderId = await getDriveFolderId();
  const json = JSON.stringify(backup, null, 2);
  const fileName = `${FILE_NAME_PREFIX}-${backup.exportedAt.slice(0, 10)}.json`;

  const boundary = `----ft-${crypto.randomUUID()}`;
  const metadata = {
    name: fileName,
    mimeType: BACKUP_MIME,
    ...(folderId ? { parents: [folderId] } : {}),
  };
  const body = buildMultipart(boundary, metadata, json, BACKUP_MIME);

  const token = await authorizeDrive(false);
  const res = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  if (!res.ok) {
    if (res.status === 401) {
      accessToken = null;
      throw new Error("drive.unauthorized");
    }
    throw new Error(`drive.requestFailed:${res.status}`);
  }

  const file = (await res.json()) as { name?: string };
  await db.syncMeta.put({
    key: "lastSyncAt",
    value: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  return file.name ?? fileName;
}

/** List previously uploaded backup files (in the chosen folder, newest first). */
export async function listBackupFiles(): Promise<DriveBackupFile[]> {
  const folderId = await getDriveFolderId();
  const q = [
    `mimeType='${BACKUP_MIME}'`,
    `trashed=false`,
    folderId ? `'${folderId}' in parents` : null,
  ]
    .filter(Boolean)
    .join(" and ");

  const res = await driveFetch(
    `files?q=${encodeURIComponent(q)}&orderBy=modifiedTime desc&pageSize=50&fields=files(id,name,modifiedTime)`
  );
  const data = (await res.json()) as { files?: DriveBackupFile[] };
  return data.files ?? [];
}

/** Download a specific backup and merge it (last-write-wins). */
export async function downloadAndImport(
  fileId: string
): Promise<ConflictSummary> {
  const token = await authorizeDrive(false);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!res.ok) {
    if (res.status === 401) {
      accessToken = null;
      throw new Error("drive.unauthorized");
    }
    throw new Error(`drive.requestFailed:${res.status}`);
  }

  const data = (await res.json()) as unknown;
  if (!validateBackup(data)) throw new Error("backup.invalid");
  return importBackup(data);
}

/** Download and import the newest backup, or return null when none exist. */
export async function downloadLatestAndImport(): Promise<ConflictSummary | null> {
  const files = await listBackupFiles();
  if (files.length === 0) return null;
  return downloadAndImport(files[0].id);
}

export async function getLastSyncAt(): Promise<string | null> {
  const meta = await db.syncMeta.get("lastSyncAt");
  return typeof meta?.value === "string" ? meta.value : null;
}
