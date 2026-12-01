import { db } from "./db";

const now = () => new Date().toISOString();

interface SeedSubtype {
  name: string;
  system?: boolean;
}

interface SeedCategory {
  name: string;
  kind: "income" | "expense";
  sortOrder: number;
  system?: boolean;
  subtypes?: SeedSubtype[];
}

const DEFAULT_CATEGORIES: SeedCategory[] = [
  { name: "Salary", kind: "income", sortOrder: 0 },
  { name: "Freelance", kind: "income", sortOrder: 1 },
  { name: "Other", kind: "income", sortOrder: 99, system: true, subtypes: [{ name: "Other", system: true }] },
  { name: "Groceries", kind: "expense", sortOrder: 0, subtypes: [{ name: "Supermarket" }, { name: "Market" }] },
  { name: "Transport", kind: "expense", sortOrder: 1, subtypes: [{ name: "Public transit" }, { name: "Fuel" }, { name: "Taxi" }] },
  { name: "Housing", kind: "expense", sortOrder: 2, subtypes: [{ name: "Rent" }, { name: "Utilities" }, { name: "Internet" }] },
  { name: "Dining", kind: "expense", sortOrder: 3 },
  { name: "Entertainment", kind: "expense", sortOrder: 4 },
  { name: "Other", kind: "expense", sortOrder: 99, system: true, subtypes: [{ name: "Other", system: true }] },
];

/**
 * Seed a small set of default categories (and a few subtypes) on first run
 * only. Category names are user data, not UI, so they are not localized.
 */
export async function seedIfEmpty(): Promise<void> {
  const count = await db.categories.count();
  if (count === 0) {
    const ts = now();
    await db.transaction("rw", db.categories, db.subtypes, async () => {
      for (const c of DEFAULT_CATEGORIES) {
        const categoryId = crypto.randomUUID();
        await db.categories.add({
          id: categoryId,
          name: c.name,
          kind: c.kind,
          archived: false,
          sortOrder: c.sortOrder,
          system: c.system,
          createdAt: ts,
          updatedAt: ts,
        });
        for (const [i, s] of (c.subtypes ?? []).entries()) {
          await db.subtypes.add({
            id: crypto.randomUUID(),
            categoryId,
            name: s.name,
            sortOrder: i,
            system: s.system,
            createdAt: ts,
            updatedAt: ts,
          });
        }
      }
    });
  }

  // The "Other" categories are non-deletable defaults and must always exist,
  // even for databases seeded before they were introduced.
  await ensureSystemCategories();
}

/** Ensure the non-deletable "Other" categories/subtypes exist for both kinds. */
export async function ensureSystemCategories(): Promise<void> {
  const ts = now();
  for (const kind of ["income", "expense"] as const) {
    const existing = await db.categories
      .filter((c) => c.kind === kind && c.system === true)
      .first();
    if (existing) continue;

    const categoryId = crypto.randomUUID();
    await db.transaction("rw", db.categories, db.subtypes, async () => {
      await db.categories.add({
        id: categoryId,
        name: "Other",
        kind,
        archived: false,
        sortOrder: 99,
        system: true,
        createdAt: ts,
        updatedAt: ts,
      });
      await db.subtypes.add({
        id: crypto.randomUUID(),
        categoryId,
        name: "Other",
        sortOrder: 0,
        system: true,
        createdAt: ts,
        updatedAt: ts,
      });
    });
  }
}
