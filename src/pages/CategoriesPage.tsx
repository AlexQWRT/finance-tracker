import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useCategories } from "@/hooks/useCategories";
import {
  archiveCategory,
  createCategory,
  createSubtype,
  deleteSubtype,
  unarchiveCategory,
  updateCategory,
  updateSubtype,
} from "@/services/categories";
import type { Category, CategoryKind, Subtype } from "@/types";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Dialog } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

export default function CategoriesPage() {
  const { t } = useTranslation();
  const { categories, subtypes } = useCategories();

  const [catDialog, setCatDialog] = useState(false);
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [catForm, setCatForm] = useState({ name: "", kind: "expense" as CategoryKind, color: "#0f172a" });

  const [subDialog, setSubDialog] = useState(false);
  const [subCategoryId, setSubCategoryId] = useState<string | null>(null);
  const [subForm, setSubForm] = useState({ name: "", color: "#0f172a" });
  const [deleteSub, setDeleteSub] = useState<Subtype | null>(null);

  const byKind = useMemo(() => {
    const income = categories.filter((c) => c.kind === "income");
    const expense = categories.filter((c) => c.kind === "expense");
    return { income, expense };
  }, [categories]);

  const openCreateCat = (kind: CategoryKind) => {
    setEditingCat(null);
    setCatForm({ name: "", kind, color: "#0f172a" });
    setCatDialog(true);
  };

  const openEditCat = (c: Category) => {
    setEditingCat(c);
    setCatForm({ name: c.name, kind: c.kind, color: c.color ?? "#0f172a" });
    setCatDialog(true);
  };

  const saveCat = async () => {
    const payload = {
      name: catForm.name.trim() || t("categories.unnamed"),
      kind: catForm.kind,
      color: catForm.color,
    };
    if (editingCat) {
      await updateCategory(editingCat.id, payload);
    } else {
      const next = categories.filter((c) => c.kind === catForm.kind).length;
      await createCategory({ ...payload, sortOrder: next, archived: false });
    }
    setCatDialog(false);
  };

  const moveCategory = async (c: Category, dir: -1 | 1) => {
    const siblings = byKind[c.kind];
    const idx = siblings.findIndex((s) => s.id === c.id);
    const other = siblings[idx + dir];
    if (!other) return;
    await Promise.all([
      updateCategory(c.id, { sortOrder: other.sortOrder }),
      updateCategory(other.id, { sortOrder: c.sortOrder }),
    ]);
  };

  const openCreateSub = (categoryId: string) => {
    setSubCategoryId(categoryId);
    setSubForm({ name: "", color: "#0f172a" });
    setSubDialog(true);
  };

  const saveSub = async () => {
    if (!subCategoryId) return;
    const existing = subtypes.get(subCategoryId) ?? [];
    await createSubtype({
      categoryId: subCategoryId,
      name: subForm.name.trim() || t("categories.unnamed"),
      color: subForm.color,
      sortOrder: existing.length,
    });
    setSubDialog(false);
  };

  const moveSubtype = async (s: Subtype, dir: -1 | 1) => {
    const siblings = subtypes.get(s.categoryId) ?? [];
    const idx = siblings.findIndex((x) => x.id === s.id);
    const other = siblings[idx + dir];
    if (!other) return;
    await Promise.all([
      updateSubtype(s.id, { sortOrder: other.sortOrder }),
      updateSubtype(other.id, { sortOrder: s.sortOrder }),
    ]);
  };

  const renderCategoryList = (list: Category[]) => (
    <div className="space-y-3">
      {list.length === 0 && (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            {t("categories.empty")}
          </CardContent>
        </Card>
      )}
      {list.map((c) => {
        const subs = subtypes.get(c.id) ?? [];
        return (
          <Card key={c.id} className={c.archived ? "opacity-60" : ""}>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="h-3 w-3 rounded-full"
                    style={{ backgroundColor: c.color }}
                  />
                  <CardTitle className="text-base">{c.name}</CardTitle>
                  {c.archived && (
                    <Badge variant="secondary">{t("common.archived")}</Badge>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => moveCategory(c, -1)}
                    aria-label={t("categories.moveUp")}
                  >
                    <ArrowUp className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => moveCategory(c, 1)}
                    aria-label={t("categories.moveDown")}
                  >
                    <ArrowDown className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => openEditCat(c)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  {!c.system && (
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => (c.archived ? unarchiveCategory(c.id) : archiveCategory(c.id))}
                      aria-label={c.archived ? t("common.restore") : t("common.archive")}
                    >
                      {c.archived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
                    </Button>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-2">
                {subs.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs"
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: s.color }}
                    />
                    <span>{s.name}</span>
                    <button
                      type="button"
                      className="text-muted-foreground hover:text-foreground"
                      onClick={() => moveSubtype(s, -1)}
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      className="text-muted-foreground hover:text-foreground"
                      onClick={() => moveSubtype(s, 1)}
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                    {!s.system && (
                      <button
                        type="button"
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() => setDeleteSub(s)}
                        aria-label={t("common.delete")}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                ))}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openCreateSub(c.id)}
                >
                  <Plus className="h-3 w-3" />
                  {t("categories.addSubtype")}
                </Button>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {t("pages.categories.title")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("pages.categories.subtitle")}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-medium">{t("categories.income")}</h2>
            <Button size="sm" onClick={() => openCreateCat("income")}>
              <Plus className="h-3 w-3" />
              {t("categories.add")}
            </Button>
          </div>
          {renderCategoryList(byKind.income)}
        </section>

        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-medium">{t("categories.expense")}</h2>
            <Button size="sm" onClick={() => openCreateCat("expense")}>
              <Plus className="h-3 w-3" />
              {t("categories.add")}
            </Button>
          </div>
          {renderCategoryList(byKind.expense)}
        </section>
      </div>

      <Dialog
        open={catDialog}
        onClose={() => setCatDialog(false)}
        title={editingCat ? t("categories.editTitle") : t("categories.addTitle")}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void saveCat();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="cat-name">{t("common.name")}</Label>
            <Input
              id="cat-name"
              value={catForm.name}
              onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
              autoFocus
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cat-kind">{t("common.kind")}</Label>
              <Select
                id="cat-kind"
                value={catForm.kind}
                onChange={(e) =>
                  setCatForm({ ...catForm, kind: e.target.value as CategoryKind })
                }
              >
                <option value="income">{t("categories.income")}</option>
                <option value="expense">{t("categories.expense")}</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cat-color">{t("common.color")}</Label>
              <input
                id="cat-color"
                type="color"
                value={catForm.color}
                onChange={(e) => setCatForm({ ...catForm, color: e.target.value })}
                className="h-9 w-full cursor-pointer rounded-md border border-input bg-transparent"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCatDialog(false)}
            >
              {t("common.cancel")}
            </Button>
            <Button type="submit">{t("common.save")}</Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={subDialog}
        onClose={() => setSubDialog(false)}
        title={t("categories.addSubtypeTitle")}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void saveSub();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="sub-name">{t("common.name")}</Label>
            <Input
              id="sub-name"
              value={subForm.name}
              onChange={(e) => setSubForm({ ...subForm, name: e.target.value })}
              autoFocus
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sub-color">{t("common.color")}</Label>
            <input
              id="sub-color"
              type="color"
              value={subForm.color}
              onChange={(e) => setSubForm({ ...subForm, color: e.target.value })}
              className="h-9 w-full cursor-pointer rounded-md border border-input bg-transparent"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setSubDialog(false)}
            >
              {t("common.cancel")}
            </Button>
            <Button type="submit">{t("common.save")}</Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={deleteSub !== null}
        onClose={() => setDeleteSub(null)}
        onConfirm={() => {
          if (deleteSub) void deleteSubtype(deleteSub.id);
          setDeleteSub(null);
        }}
        title={t("confirm.deleteSubtypeTitle")}
        description={t("confirm.deleteSubtypeMessage", { name: deleteSub?.name ?? "" })}
        confirmLabel={t("common.delete")}
      />
    </div>
  );
}
