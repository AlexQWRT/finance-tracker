import { useLiveQuery } from "./useLiveQuery";
import { db } from "@/db/db";
import type { Category, Subtype } from "@/types";

/** Live categories (ordered) plus their subtypes grouped by categoryId. */
export function useCategories() {
  const categories = useLiveQuery(
    () => db.categories.orderBy("sortOrder").toArray(),
    []
  );
  const subtypes = useLiveQuery(
    () => db.subtypes.orderBy("sortOrder").toArray(),
    []
  );

  const visible = (categories ?? []).filter((c) => !c.deleted);
  const allSubtypes = (subtypes ?? []).filter((s) => !s.deleted);

  const subtypeMap = new Map<string, Subtype[]>();
  for (const s of allSubtypes) {
    const arr = subtypeMap.get(s.categoryId) ?? [];
    arr.push(s);
    subtypeMap.set(s.categoryId, arr);
  }

  return {
    categories: visible,
    subtypes: subtypeMap,
    allSubtypes,
    byId: (id: string | undefined) =>
      visible.find((c) => c.id === id) as Category | undefined,
  };
}
