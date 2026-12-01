import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  Check,
  Download,
  Folder,
  FolderOpen,
  Trash2,
  Upload,
} from "lucide-react";
import { useLiveQuery } from "@/hooks/useLiveQuery";
import { db } from "@/db/db";
import { useUIStore, type Accent, type ThemeMode } from "@/state/ui";
import { CURRENCIES } from "@/lib/currencies";
import {
  downloadBackup,
  exportBackup,
  importBackup,
  validateBackup,
  type ConflictSummary,
} from "@/services/backup";
import {
  authorizeDrive,
  downloadAndImport,
  downloadLatestAndImport,
  getDriveFolderId,
  isDriveConfigured,
  listBackupFiles,
  listFolders,
  setDriveFolderId,
  uploadBackup,
  type DriveBackupFile,
  type DriveFolder,
} from "@/services/drive";
import { formatDate } from "@/lib/dates";
import { resetAllData } from "@/services/reset";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Dialog } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

function errorKey(msg: string): string {
  if (msg.startsWith("drive.requestFailed")) return "errors.drive.requestFailed";
  if (msg === "drive.notConfigured") return "errors.drive.notConfigured";
  if (msg === "drive.authFailed") return "errors.drive.authFailed";
  if (msg === "drive.cancelled") return "errors.drive.cancelled";
  if (msg === "drive.gisLoadFailed") return "errors.drive.gisLoadFailed";
  if (msg === "drive.unauthorized") return "errors.drive.unauthorized";
  if (msg === "backup.invalid") return "errors.backup.invalid";
  return "errors.generic";
}

export default function SettingsPage() {
  const { t, i18n } = useTranslation();
  const baseCurrency = useUIStore((s) => s.baseCurrency);
  const setBaseCurrency = useUIStore((s) => s.setBaseCurrency);
  const theme = useUIStore((s) => s.theme);
  const setTheme = useUIStore((s) => s.setTheme);
  const accent = useUIStore((s) => s.accent);
  const setAccent = useUIStore((s) => s.setAccent);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {t("pages.settings.title")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("pages.settings.subtitle")}
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("common.language")}</CardTitle>
          <CardDescription>{t("settings.languageHint")}</CardDescription>
        </CardHeader>
        <CardContent>
          <Select
            id="language"
            value={i18n.resolvedLanguage ?? "en"}
            onChange={(e) => i18n.changeLanguage(e.target.value)}
            className="max-w-xs"
          >
            <option value="en">English</option>
            <option value="ru">Русский</option>
          </Select>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("settings.appearance")}</CardTitle>
          <CardDescription>{t("settings.appearanceHint")}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="theme">{t("settings.themeLabel")}</Label>
            <Select id="theme" value={theme} onChange={(e) => setTheme(e.target.value as ThemeMode)}>
              <option value="system">{t("settings.theme.system")}</option>
              <option value="light">{t("settings.theme.light")}</option>
              <option value="dark">{t("settings.theme.dark")}</option>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="accent">{t("settings.accentLabel")}</Label>
            <Select id="accent" value={accent} onChange={(e) => setAccent(e.target.value as Accent)}>
              {(["default", "blue", "green", "purple", "rose"] as Accent[]).map((a) => (
                <option key={a} value={a}>
                  {t(`settings.accent.${a}`)}
                </option>
              ))}
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("settings.baseCurrency")}</CardTitle>
          <CardDescription>{t("settings.baseCurrencyHint")}</CardDescription>
        </CardHeader>
        <CardContent>
          <Select
            id="base-currency"
            value={baseCurrency ?? ""}
            onChange={(e) => setBaseCurrency(e.target.value || null)}
            className="max-w-xs"
          >
            <option value="">{t("settings.autoCurrency")}</option>
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} — {c.name}
              </option>
            ))}
          </Select>
        </CardContent>
      </Card>

      <BackupSection />
      <DriveSection />
      <ResetDataSection />
    </div>
  );
}

function BackupSection() {
  const { t } = useTranslation();
  const fileRef = useRef<HTMLInputElement>(null);
  const [summary, setSummary] = useState<ConflictSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onExport = async () => {
    const backup = await exportBackup();
    downloadBackup(backup);
  };

  const onImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const data: unknown = JSON.parse(await file.text());
      if (!validateBackup(data)) {
        setError(t("errors.backup.invalid"));
        return;
      }
      setSummary(await importBackup(data));
    } catch {
      setError(t("errors.backup.invalid"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("settings.backup")}</CardTitle>
        <CardDescription>{t("settings.backupDesc")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void onExport()}>
            <Download className="h-4 w-4" />
            {t("settings.export")}
          </Button>
          <Button variant="outline" onClick={() => fileRef.current?.click()}>
            <Upload className="h-4 w-4" />
            {t("settings.import")}
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            className="hidden"
            onChange={(e) => void onImport(e)}
          />
        </div>

        {busy && <p className="text-sm text-muted-foreground">{t("common.loading")}</p>}
        {error && <p className="text-sm text-destructive">{error}</p>}

        {summary && (
          <div className="rounded-lg border p-4">
            <div className="mb-2 text-sm font-medium">{t("settings.conflictTitle")}</div>
            <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              <SummaryStat label={t("settings.added")} value={summary.added} />
              <SummaryStat label={t("settings.updated")} value={summary.updated} />
              <SummaryStat label={t("settings.ignored")} value={summary.ignored} />
              <SummaryStat label={t("settings.deleted")} value={summary.deleted} />
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function SummaryStat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="text-lg font-semibold">{value}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  );
}

function DriveSection() {
  const { t, i18n } = useTranslation();
  const configured = isDriveConfigured();

  const [authorized, setAuthorized] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [folderOpen, setFolderOpen] = useState(false);

  const folderId = useLiveQuery(async () => getDriveFolderId(), []);
  const lastSync = useLiveQuery(async () => {
    const meta = await db.syncMeta.get("lastSyncAt");
    return typeof meta?.value === "string" ? meta.value : null;
  }, []);
  const backups = useLiveQuery(async () => {
    if (!configured || !authorized) return [] as DriveBackupFile[];
    try {
      return await listBackupFiles();
    } catch {
      return [] as DriveBackupFile[];
    }
  }, [configured, authorized]);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    setMessage(null);
    try {
      await fn();
    } catch (err) {
      setError(t(errorKey(err instanceof Error ? err.message : "errors.generic")));
    } finally {
      setBusy(null);
    }
  };

  const onAuthorize = () =>
    run("auth", async () => {
      await authorizeDrive(true);
      setAuthorized(true);
      setMessage(t("settings.authorized"));
    });

  const onUpload = () =>
    run("upload", async () => {
      const name = await uploadBackup();
      setMessage(t("settings.uploaded", { name }));
    });

  const onDownloadLatest = () =>
    run("download", async () => {
      const summary = await downloadLatestAndImport();
      if (!summary) setMessage(t("settings.noBackups"));
      else setMessage(t("settings.imported"));
    });

  const onImportFile = (fileId: string) =>
    run("download", async () => {
      await downloadAndImport(fileId);
      setMessage(t("settings.imported"));
    });

  if (!configured) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t("settings.drive")}</CardTitle>
          <CardDescription>{t("settings.driveDesc")}</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">{t("settings.notConfigured")}</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("settings.drive")}</CardTitle>
        <CardDescription>{t("settings.driveDesc")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {!authorized ? (
            <Button onClick={() => void onAuthorize()} disabled={busy === "auth"}>
              {t("settings.authorize")}
            </Button>
          ) : (
            <Badge variant="secondary" className="gap-1">
              <Check className="h-3 w-3" />
              {t("settings.authorized")}
            </Badge>
          )}
          <Button variant="outline" onClick={() => setFolderOpen(true)} disabled={!authorized}>
            <Folder className="h-4 w-4" />
            {t("settings.chooseFolder")}
          </Button>
        </div>

        <div className="text-sm text-muted-foreground">
          {t("settings.currentFolder")}:{" "}
          <span className="font-medium text-foreground">
            {folderId ?? t("settings.noFolder")}
          </span>
        </div>
        {lastSync && (
          <div className="text-sm text-muted-foreground">
            {t("settings.lastSync")}: {formatDate(lastSync, i18n.language, "PPpp")}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void onUpload()} disabled={!authorized || busy !== null}>
            <Upload className="h-4 w-4" />
            {t("settings.upload")}
          </Button>
          <Button variant="outline" onClick={() => void onDownloadLatest()} disabled={!authorized || busy !== null}>
            <Download className="h-4 w-4" />
            {t("settings.downloadLatest")}
          </Button>
        </div>

        {message && <p className="text-sm text-emerald-600 dark:text-emerald-400">{message}</p>}
        {error && <p className="text-sm text-destructive">{error}</p>}

        {(backups ?? []).length > 0 && (
          <div className="space-y-2">
            <div className="text-sm font-medium">{t("settings.backupFiles")}</div>
            <div className="divide-y rounded-lg border">
              {backups!.map((f) => (
                <div key={f.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <div className="truncate">{f.name}</div>
                    {f.modifiedTime && (
                      <div className="text-xs text-muted-foreground">
                        {formatDate(f.modifiedTime, i18n.language, "PPpp")}
                      </div>
                    )}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void onImportFile(f.id)}
                    disabled={busy !== null}
                  >
                    {t("settings.importFile")}
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>

      <FolderBrowser
        open={folderOpen}
        onClose={() => setFolderOpen(false)}
        onSelect={async (id) => {
          await setDriveFolderId(id);
          setFolderOpen(false);
        }}
      />
    </Card>
  );
}

function FolderBrowser({
  open,
  onClose,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (folderId: string) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [parentId, setParentId] = useState<string | null>(null);
  const [folders, setFolders] = useState<DriveFolder[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async (id: string | null) => {
    setBusy(true);
    setError(null);
    try {
      setFolders(await listFolders(id ?? undefined));
    } catch (err) {
      setError(t(errorKey(err instanceof Error ? err.message : "errors.generic")));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (open) {
      setParentId(null);
      void load(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <Dialog open={open} onClose={onClose} title={t("settings.chooseFolder")}>
      <div className="space-y-3">
        <Button
          variant="outline"
          size="sm"
          onClick={() => void onSelect("")}
        >
          {t("settings.useRoot")}
        </Button>

        {parentId && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setParentId(null);
              void load(null);
            }}
          >
            ← {t("settings.upToRoot")}
          </Button>
        )}

        {busy && <p className="text-sm text-muted-foreground">{t("common.loading")}</p>}
        {error && <p className="text-sm text-destructive">{error}</p>}

        <div className="max-h-80 divide-y overflow-y-auto rounded-lg border">
          {folders.length === 0 && !busy && (
            <div className="px-3 py-6 text-center text-sm text-muted-foreground">
              {t("settings.noFolders")}
            </div>
          )}
          {folders.map((f) => (
            <div key={f.id} className="flex items-center justify-between gap-2 px-3 py-2">
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm hover:underline"
                onClick={() => {
                  setParentId(f.id);
                  void load(f.id);
                }}
              >
                <FolderOpen className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="truncate">{f.name}</span>
              </button>
              <Button size="sm" variant="outline" onClick={() => void onSelect(f.id)}>
                {t("settings.select")}
              </Button>
            </div>
          ))}
        </div>
      </div>
    </Dialog>
  );
}

function ResetDataSection() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const onReset = async () => {
    setBusy(true);
    setDone(false);
    try {
      await resetAllData();
      setDone(true);
    } finally {
      setBusy(false);
      setOpen(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("settings.resetData")}</CardTitle>
        <CardDescription>{t("settings.resetDataDesc")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <Button variant="destructive" onClick={() => setOpen(true)} disabled={busy}>
          <Trash2 className="h-4 w-4" />
          {t("settings.resetData")}
        </Button>
        {done && (
          <p className="text-sm text-emerald-600 dark:text-emerald-400">
            {t("settings.dataReset")}
          </p>
        )}
        <ConfirmDialog
          open={open}
          onClose={() => setOpen(false)}
          onConfirm={() => void onReset()}
          title={t("confirm.resetTitle")}
          description={t("confirm.resetMessage")}
          confirmLabel={t("settings.resetData")}
        />
      </CardContent>
    </Card>
  );
}
