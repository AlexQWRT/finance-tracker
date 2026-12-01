import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Pencil, Plus, Repeat, Trash2 } from "lucide-react";
import { useLiveQuery } from "@/hooks/useLiveQuery";
import { db } from "@/db/db";
import { useAccounts } from "@/hooks/useAccounts";
import { useCategories } from "@/hooks/useCategories";
import {
  deleteRecurring,
  setRecurringActive,
} from "@/services/recurring";
import { formatMoney } from "@/lib/dates";
import type { RecurringTransaction } from "@/types";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

export function describeFrequency(r: RecurringTransaction, t: (k: string) => string): string {
  if (r.interval <= 1) return t(`recurring.freq.${r.frequency}`);
  return `${t("recurring.every")} ${r.interval} ${t(`recurring.unit.${r.frequency}`)}`;
}

export default function RecurringPage() {
  const { t, i18n } = useTranslation();
  const lng = i18n.language;
  const navigate = useNavigate();
  const { byId: accountById } = useAccounts();
  const { byId: categoryById } = useCategories();

  const recurring = useLiveQuery(() => db.recurring.orderBy("startDate").toArray(), []);

  const [deleteTarget, setDeleteTarget] = useState<RecurringTransaction | null>(null);

  const list = (recurring ?? []).filter((r) => !r.deleted);

  const amountLabel = (r: RecurringTransaction) => {
    if (r.kind === "transfer") {
      return `${formatMoney(r.fromAmount ?? 0, accountById(r.fromAccountId)?.currency ?? "USD", lng)} → ${formatMoney(r.toAmount ?? 0, accountById(r.toAccountId)?.currency ?? "USD", lng)}`;
    }
    if (r.parts?.length) {
      const total = r.parts.reduce((sum, p) => sum + p.amount, 0);
      return formatMoney(total, r.currency ?? "USD", lng);
    }
    const sign = r.kind === "income" ? "+" : "−";
    return `${sign}${formatMoney(r.amount ?? 0, accountById(r.accountId)?.currency ?? "USD", lng)}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t("recurring.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("recurring.subtitle")}</p>
        </div>
        <Button onClick={() => navigate("/recurring/new")}>
          <Plus className="h-4 w-4" />
          {t("recurring.add")}
        </Button>
      </div>

      {list.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            {t("recurring.empty")}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {list.map((r) => {
            const title = r.name || (r.kind === "transfer" ? t("tx.kind.transfer") : r.parts?.length ? t("tx.split") : categoryById(r.categoryId)?.name ?? t("common.uncategorized"));
            return (
              <Card key={r.id} className={r.active ? "" : "opacity-60"}>
                <CardContent className="flex items-center justify-between gap-3 pt-6">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Repeat className="h-4 w-4 text-muted-foreground" />
                      <span className="font-medium">{title}</span>
                      {!r.active && <Badge variant="secondary">{t("recurring.paused")}</Badge>}
                    </div>
                    <div className="mt-1 text-sm text-muted-foreground">
                      {describeFrequency(r, t)} · {t("recurring.since")} {r.startDate}
                      {r.endDate ? ` · ${t("recurring.until")} ${r.endDate}` : ""}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="font-medium">{amountLabel(r)}</span>
                    <Button variant="outline" size="sm" onClick={() => void setRecurringActive(r.id, !r.active)}>
                      {r.active ? t("recurring.pause") : t("recurring.resume")}
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => navigate(`/recurring/${r.id}/edit`)} aria-label={t("common.edit")}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => setDeleteTarget(r)} aria-label={t("common.delete")}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) void deleteRecurring(deleteTarget.id);
          setDeleteTarget(null);
        }}
        title={t("confirm.deleteRecurringTitle")}
        description={t("confirm.deleteRecurringMessage")}
        confirmLabel={t("common.delete")}
      />
    </div>
  );
}
