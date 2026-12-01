import { db } from "@/db/db";
import { seedIfEmpty } from "@/db/seed";

/**
 * Wipe every table (all finance data, sync metadata and tombstones) and
 * re-seed the default categories. Device-local preferences (theme, language,
 * accent, base currency) live in Zustand/localStorage and are intentionally
 * left untouched — see PLAN.md §5.10.
 */
export async function resetAllData(): Promise<void> {
  await db.transaction(
    "rw",
    [
      db.accounts,
      db.categories,
      db.subtypes,
      db.transactions,
      db.splitParts,
      db.syncMeta,
      db.recurring,
    ],
    async () => {
      await db.accounts.clear();
      await db.categories.clear();
      await db.subtypes.clear();
      await db.transactions.clear();
      await db.splitParts.clear();
      await db.syncMeta.clear();
      await db.recurring.clear();
    }
  );

  // Re-seed defaults (which also ensures the non-deletable "Other" categories).
  await seedIfEmpty();
}
