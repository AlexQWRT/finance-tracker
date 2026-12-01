import { describe, expect, it } from "vitest";
import { db } from "@/db/db";
import { resetAllData } from "./reset";

const TS = "2024-01-01T00:00:00.000Z";

async function seedEverything(): Promise<void> {
  await db.accounts.add({
    id: "a1",
    name: "Cash",
    currency: "USD",
    kind: "cash",
    initialBalance: 0,
    archived: false,
    createdAt: TS,
    updatedAt: TS,
  });
  await db.categories.add({
    id: "c1",
    name: "Custom",
    kind: "expense",
    sortOrder: 0,
    archived: false,
    createdAt: TS,
    updatedAt: TS,
  });
  await db.subtypes.add({
    id: "s1",
    categoryId: "c1",
    name: "Sub",
    sortOrder: 0,
    createdAt: TS,
    updatedAt: TS,
  });
  await db.transactions.add({
    id: "t1",
    kind: "expense",
    accountId: "a1",
    amount: 10,
    date: "2024-01-01",
    createdAt: TS,
    updatedAt: TS,
  });
  await db.splitParts.add({
    id: "sp1",
    parentId: "t1",
    accountId: "a1",
    amount: 10,
    kind: "expense",
    createdAt: TS,
    updatedAt: TS,
  });
  await db.syncMeta.add({ key: "driveFolderId", value: "folder", updatedAt: TS });
  await db.recurring.add({
    id: "r1",
    kind: "expense",
    accountId: "a1",
    amount: 5,
    frequency: "monthly",
    interval: 1,
    startDate: "2024-01-01",
    active: true,
    createdAt: TS,
    updatedAt: TS,
  });
}

describe("services/reset.resetAllData", () => {
  it("clears every table and re-seeds default categories", async () => {
    await seedEverything();

    await resetAllData();

    expect(await db.accounts.count()).toBe(0);
    expect(await db.subtypes.count()).toBeGreaterThan(0);
    expect(await db.transactions.count()).toBe(0);
    expect(await db.splitParts.count()).toBe(0);
    expect(await db.syncMeta.count()).toBe(0);
    expect(await db.recurring.count()).toBe(0);

    // Categories were re-seeded (defaults, not the custom "Custom" one).
    const categories = await db.categories.toArray();
    expect(categories.length).toBeGreaterThan(0);
    expect(categories.some((c) => c.name === "Custom")).toBe(false);

    // The non-deletable "Other" categories are present for both kinds.
    const system = categories.filter((c) => c.system === true);
    expect(system.map((c) => c.kind).sort()).toEqual(["expense", "income"]);
  });

  it("is idempotent: a second reset does not duplicate seeds", async () => {
    await seedEverything();
    await resetAllData();
    const count = await db.categories.count();
    const subtypeCount = await db.subtypes.count();

    await resetAllData();

    expect(await db.categories.count()).toBe(count);
    expect(await db.subtypes.count()).toBe(subtypeCount);
  });
});
