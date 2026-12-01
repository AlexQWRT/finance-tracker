import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Check } from "lucide-react";
import { useCategories } from "@/hooks/useCategories";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

interface CategoryPickerProps {
  kind: "income" | "expense";
  value: string; // subtypeId ("" = none)
  onChange: (subtypeId: string) => void;
}

/**
 * A single "category" field. The user picks a subtype (shown as the category),
 * while the parent category is only used to group subtypes in the picker.
 */
export function CategoryPicker({ kind, value, onChange }: CategoryPickerProps) {
  const { t } = useTranslation();
  const { categories, subtypes, allSubtypes } = useCategories();
  const [open, setOpen] = useState(false);

  const selected = allSubtypes.find((s) => s.id === value);
  const kindCategories = categories.filter((c) => c.kind === kind);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-9 w-full items-center justify-between rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        <span className={selected ? "" : "text-muted-foreground"}>
          {selected ? selected.name : t("common.select")}
        </span>
        <span className="text-xs text-muted-foreground">▾</span>
      </button>

      <Dialog open={open} onClose={() => setOpen(false)} title={t("common.category")}>
        <div className="space-y-5">
          {kindCategories.map((c) => {
            const subs = subtypes.get(c.id) ?? [];
            if (subs.length === 0) return null;
            return (
              <div key={c.id}>
                <div className="mb-2 flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: c.color ?? "#888" }}
                  />
                  <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {c.name}
                  </span>
                </div>
                <div className="grid gap-1.5">
                  {subs.map((s) => {
                    const isSelected = s.id === value;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          onChange(s.id);
                          setOpen(false);
                        }}
                        className={cn(
                          "flex items-center justify-between rounded-md px-3 py-2 text-left text-sm transition-colors",
                          isSelected
                            ? "bg-primary/10 text-foreground"
                            : "hover:bg-accent"
                        )}
                      >
                        <span>{s.name}</span>
                        {isSelected && <Check className="h-4 w-4 text-primary" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
          {kindCategories.every((c) => (subtypes.get(c.id) ?? []).length === 0) && (
            <p className="py-4 text-center text-sm text-muted-foreground">
              {t("categories.empty")}
            </p>
          )}
        </div>
        <div className="mt-4 flex justify-end">
          <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
            {t("common.close")}
          </Button>
        </div>
      </Dialog>
    </>
  );
}
