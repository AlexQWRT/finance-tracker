import { db } from "@/db/db";
import type {
  Account,
  Category,
  RecurringTransaction,
  SplitPart,
  Subtype,
  SyncMeta,
  Transaction,
} from "@/types";

export const BACKUP_SCHEMA_VERSION = 1;

export interface BackupFile {
  schemaVersion: number;
  exportedAt: string;
  accounts: Account[];
  categories: Category[];
  subtypes: Subtype[];
  transactions: Transaction[];
  splitParts: SplitPart[];
  syncMeta: SyncMeta[];
  recurring: RecurringTransaction[];
}

export interface ConflictSummary {
  added: number; // new non-deleted records inserted
  updated: number; // existing records overwritten by newer incoming
  ignored: number; // older incoming records skipped
  deleted: number; // live records tombstoned by a newer deleted incoming
}

// Each table is merged by a stable primary key. Every table uses `id` except
// syncMeta, whose primary key is `key`.
const TABLES = [
  { name: "accounts", idField: "id" },
  { name: "categories", idField: "id" },
  { name: "subtypes", idField: "id" },
  { name: "transactions", idField: "id" },
  { name: "splitParts", idField: "id" },
  { name: "syncMeta", idField: "key" },
  { name: "recurring", idField: "id" },
] as const;

type TableName = (typeof TABLES)[number]["name"];

/** Serialize every table to a JSON backup object. */
export async function exportBackup(): Promise<BackupFile> {
  const [accounts, categories, subtypes, transactions, splitParts, syncMeta, recurring] =
    await Promise.all(
      TABLES.map((t) => db.table(t.name).toArray())
    );

  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    accounts: accounts as Account[],
    categories: categories as Category[],
    subtypes: subtypes as Subtype[],
    transactions: transactions as Transaction[],
    splitParts: splitParts as SplitPart[],
    syncMeta: syncMeta as SyncMeta[],
    recurring: recurring as RecurringTransaction[],
  };
}

/** Trigger a browser download of the backup JSON file. */
export function downloadBackup(backup: BackupFile, date = new Date()): void {
  const blob = new Blob([JSON.stringify(backup, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const stamp = date.toISOString().slice(0, 10);
  a.href = url;
  a.download = `finance-tracker-backup-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function validateBackup(data: unknown): data is BackupFile {
  if (typeof data !== "object" || data === null) return false;
  const b = data as Partial<BackupFile>;
  return (
    typeof b.schemaVersion === "number" &&
    Array.isArray(b.accounts) &&
    Array.isArray(b.categories) &&
    Array.isArray(b.subtypes) &&
    Array.isArray(b.transactions) &&
    Array.isArray(b.splitParts) &&
    Array.isArray(b.syncMeta)
    // `recurring` is optional for backward compatibility with older backups.
  );
}

interface SyncRow {
  updatedAt?: string;
  deleted?: boolean;
}

/**
 * Merge a backup into the local DB with last-write-wins (PLAN.md §6).
 * Per-record comparison by primary key + ISO `updatedAt`; tombstones propagate
 * and win only when newer. Returns a conflict summary for the UI.
 */
export async function importBackup(
  backup: BackupFile
): Promise<ConflictSummary> {
  const summary: ConflictSummary = {
    added: 0,
    updated: 0,
    ignored: 0,
    deleted: 0,
  };

  const merge = async (name: TableName, idField: "id" | "key") => {
    const incoming = (backup[name] as unknown as Record<string, unknown>[] | undefined) ?? [];
    for (const raw of incoming) {
      if (!raw || typeof raw !== "object") continue;
      const id = raw[idField];
      if (typeof id !== "string" || !id) continue;

      const row = raw as SyncRow;
      const existing = (await db.table(name).get(id)) as
        | (SyncRow & Record<string, unknown>)
        | undefined;

      if (!existing) {
        if (row.deleted) {
          summary.ignored++; // tombstone for a record we don't have
        } else {
          await db.table(name).put(raw);
          summary.added++;
        }
        continue;
      }

      const incomingTs = row.updatedAt ?? "";
      const existingTs = existing.updatedAt ?? "";
      if (incomingTs <= existingTs) {
        summary.ignored++; // incoming is older — keep local
        continue;
      }

      if (row.deleted) {
        if (!existing.deleted) {
          await db.table(name).put({ ...existing, deleted: true });
          summary.deleted++;
        } else {
          summary.ignored++;
        }
      } else {
        await db.table(name).put(raw);
        summary.updated++;
      }
    }
  };

  await db.transaction(
    "rw",
    TABLES.map((t) => t.name),
    async () => {
      for (const table of TABLES) {
        await merge(table.name, table.idField);
      }
    }
  );

  return summary;
}
