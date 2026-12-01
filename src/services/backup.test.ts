import { describe, expect, it } from "vitest";
import { db } from "@/db/db";
import type { Account } from "@/types";
import {
  BACKUP_SCHEMA_VERSION,
  exportBackup,
  importBackup,
  validateBackup,
  type BackupFile,
} from "./backup";

function account(id: string, name: string, updatedAt: string): Account {
  return {
    id,
    name,
    currency: "USD",
    kind: "bank",
    initialBalance: 0,
    archived: false,
    createdAt: updatedAt,
    updatedAt,
  };
}

function emptyBackup(): BackupFile {
  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: "2024-01-01T00:00:00.000Z",
    accounts: [],
    categories: [],
    subtypes: [],
    transactions: [],
    splitParts: [],
    syncMeta: [],
    recurring: [],
  };
}

describe("services/backup.validateBackup", () => {
  it("accepts a well-formed backup", () => {
    expect(validateBackup(emptyBackup())).toBe(true);
  });

  it("accepts older backups missing the recurring table", () => {
    const legacy = { ...emptyBackup() } as Partial<BackupFile>;
    delete legacy.recurring;
    expect(validateBackup(legacy)).toBe(true);
  });

  it("rejects non-objects and malformed data", () => {
    expect(validateBackup(null)).toBe(false);
    expect(validateBackup("nope")).toBe(false);
    expect(validateBackup({})).toBe(false);
    expect(validateBackup({ schemaVersion: 1 })).toBe(false);
  });
});

describe("services/backup.exportBackup", () => {
  it("serializes every table with the schema version", async () => {
    await db.accounts.put(account("a", "Cash", "2024-01-01T00:00:00.000Z"));
    const backup = await exportBackup();
    expect(backup.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);
    expect(backup.accounts).toHaveLength(1);
    expect(backup.accounts[0].id).toBe("a");
    // All tables are present as arrays.
    for (const key of ["categories", "subtypes", "transactions", "splitParts", "syncMeta", "recurring"]) {
      expect(Array.isArray((backup as unknown as Record<string, unknown>)[key])).toBe(true);
    }
  });
});

describe("services/backup.importBackup", () => {
  it("adds records missing locally", async () => {
    const backup = emptyBackup();
    backup.accounts.push(account("a", "Cash", "2024-01-01T00:00:00.000Z"));

    const summary = await importBackup(backup);
    expect(summary.added).toBe(1);
    expect((await db.accounts.get("a"))?.name).toBe("Cash");
  });

  it("overwrites an older local record with a newer incoming one", async () => {
    await db.accounts.put(account("a", "Old Name", "2024-01-01T00:00:00.000Z"));
    const backup = emptyBackup();
    backup.accounts.push(account("a", "New Name", "2024-02-01T00:00:00.000Z"));

    const summary = await importBackup(backup);
    expect(summary.updated).toBe(1);
    expect((await db.accounts.get("a"))?.name).toBe("New Name");
  });

  it("ignores an older incoming record (last-write-wins keeps local)", async () => {
    await db.accounts.put(account("a", "Local", "2024-02-01T00:00:00.000Z"));
    const backup = emptyBackup();
    backup.accounts.push(account("a", "Stale", "2024-01-01T00:00:00.000Z"));

    const summary = await importBackup(backup);
    expect(summary.ignored).toBe(1);
    expect((await db.accounts.get("a"))?.name).toBe("Local");
  });

  it("propagates a newer tombstone onto a live record", async () => {
    await db.accounts.put(account("a", "Live", "2024-01-01T00:00:00.000Z"));
    const backup = emptyBackup();
    backup.accounts.push({ ...account("a", "Live", "2024-02-01T00:00:00.000Z"), deleted: true });

    const summary = await importBackup(backup);
    expect(summary.deleted).toBe(1);
    expect((await db.accounts.get("a"))?.deleted).toBe(true);
  });

  it("ignores a tombstone for a record that does not exist locally", async () => {
    const backup = emptyBackup();
    backup.accounts.push({ ...account("ghost", "Ghost", "2024-01-01T00:00:00.000Z"), deleted: true });

    const summary = await importBackup(backup);
    expect(summary.ignored).toBe(1);
    expect(await db.accounts.get("ghost")).toBeUndefined();
  });

  it("does not resurrect a locally-deleted record with an older live incoming", async () => {
    await db.accounts.put({ ...account("a", "Deleted", "2024-02-01T00:00:00.000Z"), deleted: true });
    const backup = emptyBackup();
    backup.accounts.push(account("a", "Live again", "2024-01-01T00:00:00.000Z"));

    const summary = await importBackup(backup);
    expect(summary.ignored).toBe(1);
    expect((await db.accounts.get("a"))?.deleted).toBe(true);
  });

  it("round-trips: export then import is idempotent", async () => {
    await db.accounts.put(account("a", "Cash", "2024-01-01T00:00:00.000Z"));
    const first = await exportBackup();
    const s1 = await importBackup(first);
    // Everything already exists with equal updatedAt, so nothing changes.
    expect(s1.added + s1.updated + s1.deleted).toBe(0);

    const second = await exportBackup();
    expect(second.accounts).toHaveLength(1);
  });
});
