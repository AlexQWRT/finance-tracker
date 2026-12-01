import { describe, expect, it } from "vitest";
import { db } from "@/db/db";
import { ensureSystemCategories, seedIfEmpty } from "./seed";

describe("db/seed", () => {
  it("seedIfEmpty populates default categories on an empty DB", async () => {
    expect(await db.categories.count()).toBe(0);
    await seedIfEmpty();

    const cats = await db.categories.toArray();
    expect(cats.length).toBeGreaterThan(0);
    expect(cats.some((c) => c.name === "Salary" && c.kind === "income")).toBe(true);
    expect(cats.some((c) => c.name === "Groceries" && c.kind === "expense")).toBe(true);
  });

  it("seedIfEmpty is idempotent (no duplicates on second run)", async () => {
    await seedIfEmpty();
    const count = await db.categories.count();
    await seedIfEmpty();
    expect(await db.categories.count()).toBe(count);
  });

  it("always ensures a system 'Other' category for both kinds", async () => {
    await seedIfEmpty();
    const incomeOther = await db.categories.filter((c) => c.kind === "income" && c.system === true).toArray();
    const expenseOther = await db.categories.filter((c) => c.kind === "expense" && c.system === true).toArray();
    expect(incomeOther).toHaveLength(1);
    expect(expenseOther).toHaveLength(1);
    expect(incomeOther[0].name).toBe("Other");
  });

  it("ensureSystemCategories repairs a DB missing the 'Other' defaults", async () => {
    // Manually insert an expense 'Other' but leave income missing.
    await ensureSystemCategories();
    const before = await db.categories.filter((c) => c.kind === "income" && c.system === true).count();
    expect(before).toBe(1);

    // Delete the income system category, then re-ensure.
    const incOther = await db.categories.filter((c) => c.kind === "income" && c.system === true).first();
    await db.categories.delete(incOther!.id);

    await ensureSystemCategories();
    const after = await db.categories.filter((c) => c.kind === "income" && c.system === true).count();
    expect(after).toBe(1);
    // The system subtype was created alongside it.
    const cat = await db.categories.filter((c) => c.kind === "income" && c.system === true).first();
    const subs = await db.subtypes.where("categoryId").equals(cat!.id).toArray();
    expect(subs).toHaveLength(1);
    expect(subs[0].system).toBe(true);
  });
});
