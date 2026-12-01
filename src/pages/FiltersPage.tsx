import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, RotateCcw } from "lucide-react";
import { useAccounts } from "@/hooks/useAccounts";
import { useCategories } from "@/hooks/useCategories";
import { useFiltersStore } from "@/state/filters";
import type { TxKind } from "@/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";

const KINDS: TxKind[] = ["income", "expense", "transfer"];

export default function FiltersPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { accounts } = useAccounts();
  const { categories } = useCategories();
  const filters = useFiltersStore();

  const set = filters.set;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => navigate(-1)} aria-label={t("common.back")}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">{t("tx.filters")}</h1>
      </div>

      <Card>
        <CardContent className="space-y-4 pt-6">
          <div className="space-y-1.5">
            <Label htmlFor="f-search">{t("common.search")}</Label>
            <Input
              id="f-search"
              value={filters.search}
              onChange={(e) => set({ search: e.target.value })}
              placeholder={t("tx.searchPlaceholder")}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="f-kind">{t("common.kind")}</Label>
            <Select
              id="f-kind"
              value={filters.kind}
              onChange={(e) => set({ kind: e.target.value as "all" | TxKind })}
            >
              <option value="all">{t("tx.filter.all")}</option>
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(`tx.kind.${k}`)}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="f-account">{t("common.account")}</Label>
            <Select id="f-account" value={filters.accountId} onChange={(e) => set({ accountId: e.target.value })}>
              <option value="">{t("tx.filter.allAccounts")}</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="f-category">{t("common.category")}</Label>
            <Select id="f-category" value={filters.categoryId} onChange={(e) => set({ categoryId: e.target.value })}>
              <option value="">{t("tx.filter.allCategories")}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="f-from">{t("dashboard.from")}</Label>
              <Input id="f-from" type="date" value={filters.from} onChange={(e) => set({ from: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="f-to">{t("dashboard.to")}</Label>
              <Input id="f-to" type="date" value={filters.to} onChange={(e) => set({ to: e.target.value })} />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <Button variant="ghost" onClick={filters.reset}>
              <RotateCcw className="h-4 w-4" />
              {t("tx.filter.reset")}
            </Button>
            <Button onClick={() => navigate("/transactions")}>{t("tx.filter.apply")}</Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
