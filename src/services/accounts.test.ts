import { describe, expect, it, vi } from "vitest";
import {
  archiveAccount,
  createAccount,
  deleteAccount,
  getAccount,
  listAccounts,
  unarchiveAccount,
  updateAccount,
} from "./accounts";

const base = () =>
  ({
    name: "Checking",
    currency: "USD",
    kind: "bank",
    initialBalance: 100,
    archived: false,
  } as const);

describe("services/accounts", () => {
  it("creates and lists accounts ordered by name", async () => {
    const a = await createAccount({ ...base(), name: "Alpha" });
    await createAccount({ ...base(), name: "Beta" });
    expect(a.id).toBeTruthy();
    expect(a.createdAt).toBeTruthy();
    expect(a.updatedAt).toBeTruthy();

    const list = await listAccounts();
    expect(list.map((x) => x.name)).toEqual(["Alpha", "Beta"]);
  });

  it("gets a single account", async () => {
    const a = await createAccount(base());
    expect((await getAccount(a.id))?.name).toBe("Checking");
    expect(await getAccount("missing")).toBeUndefined();
  });

  it("updates fields and bumps updatedAt", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2024-01-01T00:00:00.000Z"));
    try {
      const a = await createAccount(base());
      vi.setSystemTime(new Date("2024-01-01T00:00:01.000Z"));
      await updateAccount(a.id, { name: "Savings", initialBalance: 500 });
      const fresh = await getAccount(a.id);
      expect(fresh?.name).toBe("Savings");
      expect(fresh?.initialBalance).toBe(500);
      expect(fresh?.updatedAt).not.toBe(a.updatedAt);
    } finally {
      vi.useRealTimers();
    }
  });

  it("archives (soft-hide) an account", async () => {
    const a = await createAccount(base());
    await archiveAccount(a.id);
    expect((await getAccount(a.id))?.archived).toBe(true);
  });

  it("unarchives (restores) an archived account", async () => {
    const a = await createAccount(base());
    await archiveAccount(a.id);
    await unarchiveAccount(a.id);
    expect((await getAccount(a.id))?.archived).toBe(false);
  });

  it("soft-deletes an account with a tombstone", async () => {
    const a = await createAccount(base());
    await deleteAccount(a.id);
    const fresh = await getAccount(a.id);
    expect(fresh?.deleted).toBe(true);
    // Tombstone is a soft delete, so the record still exists.
    expect(fresh).toBeDefined();
  });
});
