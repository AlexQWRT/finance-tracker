import { db } from "@/db/db";
import type { Category, Subtype } from "@/types";
import { nowISO } from "@/lib/dates";

export type CategoryInput = Omit<Category, "id" | "createdAt" | "updatedAt">;
export type SubtypeInput = Omit<Subtype, "id" | "createdAt" | "updatedAt">;

export function listCategories(): Promise<Category[]> {
  return db.categories.orderBy("sortOrder").toArray();
}

export function listSubtypes(categoryId: string): Promise<Subtype[]> {
  return db.subtypes
    .where("categoryId")
    .equals(categoryId)
    .sortBy("sortOrder");
}

export async function createCategory(input: CategoryInput): Promise<Category> {
  const ts = nowISO();
  const category: Category = {
    ...input,
    id: crypto.randomUUID(),
    createdAt: ts,
    updatedAt: ts,
  };
  await db.categories.add(category);
  return category;
}

export async function updateCategory(
  id: string,
  patch: Partial<CategoryInput>
): Promise<void> {
  await db.categories.update(id, { ...patch, updatedAt: nowISO() });
}

export async function archiveCategory(id: string): Promise<void> {
  await db.categories.update(id, { archived: true, updatedAt: nowISO() });
}

export async function unarchiveCategory(id: string): Promise<void> {
  await db.categories.update(id, { archived: false, updatedAt: nowISO() });
}

export async function deleteCategory(id: string): Promise<void> {
  await db.categories.update(id, { deleted: true, updatedAt: nowISO() });
}

export async function createSubtype(input: SubtypeInput): Promise<Subtype> {
  const ts = nowISO();
  const subtype: Subtype = {
    ...input,
    id: crypto.randomUUID(),
    createdAt: ts,
    updatedAt: ts,
  };
  await db.subtypes.add(subtype);
  return subtype;
}

export async function updateSubtype(
  id: string,
  patch: Partial<SubtypeInput>
): Promise<void> {
  await db.subtypes.update(id, { ...patch, updatedAt: nowISO() });
}

export async function deleteSubtype(id: string): Promise<void> {
  await db.subtypes.update(id, { deleted: true, updatedAt: nowISO() });
}
