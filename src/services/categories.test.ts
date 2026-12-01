import { describe, expect, it } from "vitest";
import {
  archiveCategory,
  createCategory,
  createSubtype,
  deleteCategory,
  deleteSubtype,
  listCategories,
  listSubtypes,
  unarchiveCategory,
  updateCategory,
  updateSubtype,
} from "./categories";

describe("services/categories", () => {
  it("creates and lists categories ordered by sortOrder", async () => {
    await createCategory({ name: "Second", kind: "expense", sortOrder: 2, archived: false });
    await createCategory({ name: "First", kind: "expense", sortOrder: 1, archived: false });
    const list = await listCategories();
    expect(list.map((c) => c.name)).toEqual(["First", "Second"]);
  });

  it("lists subtypes for a category ordered by sortOrder", async () => {
    const cat = await createCategory({ name: "Food", kind: "expense", sortOrder: 0, archived: false });
    await createSubtype({ categoryId: cat.id, name: "B", sortOrder: 1 });
    await createSubtype({ categoryId: cat.id, name: "A", sortOrder: 0 });
    const subs = await listSubtypes(cat.id);
    expect(subs.map((s) => s.name)).toEqual(["A", "B"]);
  });

  it("updates a category and subtype", async () => {
    const cat = await createCategory({ name: "Food", kind: "expense", sortOrder: 0, archived: false });
    await updateCategory(cat.id, { name: "Dining", color: "#f00" });
    expect((await listCategories()).find((c) => c.id === cat.id)?.name).toBe("Dining");

    const sub = await createSubtype({ categoryId: cat.id, name: "Cafe", sortOrder: 0 });
    await updateSubtype(sub.id, { name: "Restaurant" });
    expect((await listSubtypes(cat.id))[0].name).toBe("Restaurant");
  });

  it("soft-deletes categories and subtypes", async () => {
    const cat = await createCategory({ name: "Food", kind: "expense", sortOrder: 0, archived: false });
    const sub = await createSubtype({ categoryId: cat.id, name: "Cafe", sortOrder: 0 });
    await deleteCategory(cat.id);
    await deleteSubtype(sub.id);

    const cats = await listCategories();
    expect(cats.find((c) => c.id === cat.id)?.deleted).toBe(true);
    const subs = await listSubtypes(cat.id);
    expect(subs.find((s) => s.id === sub.id)?.deleted).toBe(true);
  });

  it("unarchives a previously archived category", async () => {
    const cat = await createCategory({ name: "Food", kind: "expense", sortOrder: 0, archived: false });
    await archiveCategory(cat.id);
    expect((await listCategories()).find((c) => c.id === cat.id)?.archived).toBe(true);
    await unarchiveCategory(cat.id);
    expect((await listCategories()).find((c) => c.id === cat.id)?.archived).toBe(false);
  });
});
