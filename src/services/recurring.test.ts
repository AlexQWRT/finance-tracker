import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/db";
import {
  createRecurring,
  deleteRecurring,
  generateRecurring,
  getRecurring,
  listRecurring,
  setRecurringActive,
  updateRecurring,
} from "./recurring";
import type { RecurringInput } from "./recurring";

const incomeTemplate = (overrides: Partial<RecurringInput> = {}): RecurringInput => ({
  kind: "income",
  accountId: "a",
  categoryId: "c",
  subtypeId: "s",
  amount: 100,
  frequency: "daily",
  interval: 1,
  startDate: "2024-01-10",
  active: true,
  ...overrides,
});

beforeEach(() => {
  // Fake only the Date clock (not timers) so Dexie/fake-indexeddb async work
  // stays on the real event loop and tests don't hang.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2024-01-15T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("services/recurring (CRUD)", () => {
  it("creates, lists and gets a recurring template", async () => {
    const r = await createRecurring(incomeTemplate());
    expect(r.id).toBeTruthy();
    expect((await listRecurring()).map((x) => x.id)).toContain(r.id);
    expect((await getRecurring(r.id))?.amount).toBe(100);
    expect(await getRecurring("missing")).toBeUndefined();
  });

  it("updates, pauses and deletes a template", async () => {
    const r = await createRecurring(incomeTemplate());
    await updateRecurring(r.id, { amount: 250 });
    expect((await getRecurring(r.id))?.amount).toBe(250);

    await setRecurringActive(r.id, false);
    expect((await getRecurring(r.id))?.active).toBe(false);

    await deleteRecurring(r.id);
    expect((await getRecurring(r.id))?.deleted).toBe(true);
  });
});

describe("services/recurring.generateRecurring", () => {
  it("materializes due daily occurrences as transactions", async () => {
    await createRecurring(incomeTemplate({ startDate: "2024-01-10" }));
    // today = 2024-01-15 → Jan 10, 11, 12, 13, 14, 15 = 6 occurrences.
    const created = await generateRecurring();
    expect(created).toBe(6);

    const txs = await db.transactions.toArray();
    expect(txs).toHaveLength(6);
    expect(txs.every((t) => t.recurringId !== undefined)).toBe(true);
    expect(txs.map((t) => t.date).sort()).toEqual([
      "2024-01-10",
      "2024-01-11",
      "2024-01-12",
      "2024-01-13",
      "2024-01-14",
      "2024-01-15",
    ]);
  });

  it("is idempotent (second run generates nothing)", async () => {
    await createRecurring(incomeTemplate({ startDate: "2024-01-10" }));
    expect(await generateRecurring()).toBe(6);
    expect(await generateRecurring()).toBe(0);
    expect(await db.transactions.count()).toBe(6);
  });

  it("respects weekly frequency and interval", async () => {
    await createRecurring(
      incomeTemplate({ frequency: "weekly", interval: 2, startDate: "2024-01-01" })
    );
    // Every 2 weeks from Mon 2024-01-01 → Jan 1, Jan 15 (then Jan 29 > today).
    const created = await generateRecurring();
    expect(created).toBe(2);
    expect((await db.transactions.toArray()).map((t) => t.date).sort()).toEqual([
      "2024-01-01",
      "2024-01-15",
    ]);
  });

  it("stops at the optional endDate", async () => {
    await createRecurring(incomeTemplate({ startDate: "2024-01-10", endDate: "2024-01-12" }));
    expect(await generateRecurring()).toBe(3);
  });

  it("skips inactive and deleted templates", async () => {
    await createRecurring(incomeTemplate({ active: false }));
    const r = await createRecurring(incomeTemplate({ startDate: "2024-01-14" }));
    await deleteRecurring(r.id);
    expect(await generateRecurring()).toBe(0);
  });

  it("materializes transfer occurrences", async () => {
    await createRecurring({
      kind: "transfer",
      fromAccountId: "a",
      toAccountId: "b",
      fromAmount: 100,
      toAmount: 90,
      exchangeRate: 1.11,
      frequency: "daily",
      interval: 1,
      startDate: "2024-01-15",
      active: true,
    });
    expect(await generateRecurring()).toBe(1);
    const tx = await db.transactions.toArray();
    expect(tx[0].kind).toBe("transfer");
    expect(tx[0].fromAccountId).toBe("a");
    expect(tx[0].exchangeRate).toBe(1.11);
  });

  it("materializes split recurring templates (parent + parts)", async () => {
    await createRecurring({
      kind: "expense",
      frequency: "daily",
      interval: 1,
      startDate: "2024-01-15",
      active: true,
      parts: [
        { accountId: "a", amount: 30, kind: "expense" },
        { accountId: "b", amount: 20, kind: "expense" },
      ],
    });
    expect(await generateRecurring()).toBe(1);
    const parent = (await db.transactions.toArray())[0];
    expect(parent.isSplit).toBe(true);
    expect(parent.splitTotal).toBe(50);
    const parts = await db.splitParts.where("parentId").equals(parent.id).toArray();
    expect(parts).toHaveLength(2);
  });
});
