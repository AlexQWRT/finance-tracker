import { describe, expect, it } from "vitest";
import { db } from "@/db/db";
import {
  createAdjustment,
  createSplit,
  createTransaction,
  createTransfer,
  deleteTransaction,
  getTransaction,
  listSplitParts,
  listTransactions,
  updateSplit,
  updateTransaction,
} from "./transactions";

describe("services/transactions", () => {
  it("creates a transaction and lists newest-first by date", async () => {
    await createTransaction({ kind: "expense", accountId: "a", amount: 10, date: "2024-01-01" });
    await createTransaction({ kind: "income", accountId: "a", amount: 20, date: "2024-02-01" });
    const list = await listTransactions();
    expect(list.map((t) => t.date)).toEqual(["2024-02-01", "2024-01-01"]);
  });

  it("gets and updates a transaction", async () => {
    const t = await createTransaction({ kind: "income", accountId: "a", amount: 5, date: "2024-01-01" });
    await updateTransaction(t.id, { amount: 99, note: "n" });
    const fresh = await getTransaction(t.id);
    expect(fresh?.amount).toBe(99);
    expect(fresh?.note).toBe("n");
    expect(await getTransaction("missing")).toBeUndefined();
  });

  it("soft-deletes a simple transaction", async () => {
    const t = await createTransaction({ kind: "expense", accountId: "a", amount: 1, date: "2024-01-01" });
    await deleteTransaction(t.id);
    expect((await getTransaction(t.id))?.deleted).toBe(true);
  });

  it("createTransfer stores transfer fields", async () => {
    const t = await createTransfer({
      fromAccountId: "a",
      toAccountId: "b",
      fromAmount: 100,
      toAmount: 90,
      exchangeRate: 1.11,
      fee: 2,
      date: "2024-01-01",
    });
    expect(t.kind).toBe("transfer");
    expect(t.fromAccountId).toBe("a");
    expect(t.toAccountId).toBe("b");
    expect(t.exchangeRate).toBe(1.11);
  });

  it("createAdjustment records a signed delta", async () => {
    const t = await createAdjustment({ accountId: "a", amount: -12.34, date: "2024-01-01" });
    expect(t.kind).toBe("adjustment");
    expect(t.amount).toBe(-12.34);
  });

  it("rejects a split with fewer than two parts", async () => {
    await expect(
      createSplit({ kind: "expense", date: "2024-01-01", parts: [{ accountId: "a", amount: 5 }] })
    ).rejects.toThrow(/at least two parts/);
  });

  it("creates a split with parts and a summed total", async () => {
    const parent = await createSplit({
      kind: "expense",
      date: "2024-01-01",
      parts: [
        { accountId: "a", amount: 10.5 },
        { accountId: "b", amount: 20.25 },
      ],
    });
    expect(parent.isSplit).toBe(true);
    expect(parent.splitTotal).toBe(30.75);
    const parts = await listSplitParts(parent.id);
    expect(parts).toHaveLength(2);
    expect(parts.every((p) => p.kind === "expense")).toBe(true);
    expect(parts.every((p) => p.parentId === parent.id)).toBe(true);
  });

  it("deleteTransaction cascades tombstones to split parts", async () => {
    const parent = await createSplit({
      kind: "expense",
      date: "2024-01-01",
      parts: [
        { accountId: "a", amount: 1 },
        { accountId: "b", amount: 2 },
      ],
    });
    await deleteTransaction(parent.id);
    expect((await getTransaction(parent.id))?.deleted).toBe(true);
    const parts = await listSplitParts(parent.id);
    expect(parts.every((p) => p.deleted === true)).toBe(true);
  });

  it("updateSplit swaps parts in place and tombstones removed ones", async () => {
    const parent = await createSplit({
      kind: "expense",
      date: "2024-01-01",
      parts: [
        { accountId: "a", amount: 1 },
        { accountId: "b", amount: 2 },
        { accountId: "c", amount: 3 },
      ],
    });
    const original = await listSplitParts(parent.id);
    const originalIds = original.map((p) => p.id).sort();

    // Reduce to two parts.
    await updateSplit(parent.id, {
      kind: "expense",
      date: "2024-01-02",
      parts: [
        { accountId: "a", amount: 10 },
        { accountId: "b", amount: 20 },
      ],
    });

    const after = await listSplitParts(parent.id);
    const live = after.filter((p) => !p.deleted);
    expect(live).toHaveLength(2);
    // The two kept parts reuse the original first two ids (stable position).
    expect(live.map((p) => p.id).sort()).toEqual(originalIds.slice(0, 2).sort());
    // The removed third part is tombstoned, not deleted from the store.
    const all = await db.splitParts.where("parentId").equals(parent.id).toArray();
    expect(all).toHaveLength(3);
    expect(all.filter((p) => p.deleted)).toHaveLength(1);

    const fresh = await getTransaction(parent.id);
    expect(fresh?.splitTotal).toBe(30);
    expect(fresh?.date).toBe("2024-01-02");
  });
});
