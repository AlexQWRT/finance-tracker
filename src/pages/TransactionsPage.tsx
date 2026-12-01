import { Fragment, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ChevronDown,
  ChevronRight,
  Pencil,
  Plus,
  Repeat,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { useLiveQuery } from "@/hooks/useLiveQuery";
import { db } from "@/db/db";
import { useAccounts } from "@/hooks/useAccounts";
import { useCategories } from "@/hooks/useCategories";
import { computeRunningBalances } from "@/services/balance";
import { deleteTransaction } from "@/services/transactions";
import { formatDate, formatMoney } from "@/lib/dates";
import { useFiltersStore, activeFilterCount } from "@/state/filters";
import type { Account, Category, SplitPart, Subtype, Transaction } from "@/types";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default function TransactionsPage() {
  const { t, i18n } = useTranslation();
  const lng = i18n.language;
  const navigate = useNavigate();
  const { allAccounts, byId: accountById } = useAccounts();
  const { byId: categoryById, allSubtypes } = useCategories();
  const filters = useFiltersStore();

  const transactions = useLiveQuery(async () => {
    const all = await db.transactions.toArray();
    // Newest date first; within the same day, most recently created first.
    return all.sort(
      (a, b) =>
        b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
    );
  }, []);
  const parts = useLiveQuery(() => db.splitParts.toArray(), []);
  const runningBalances = useLiveQuery(
    () => computeRunningBalances(allAccounts),
    [allAccounts]
  );

  const [expanded, setExpanded] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null);

  const subtypeById = useMemo(
    () => new Map(allSubtypes.map((s) => [s.id, s])),
    [allSubtypes]
  );

  const partsByParent = useMemo(() => {
    const map = new Map<string, SplitPart[]>();
    for (const p of parts ?? []) {
      if (p.deleted) continue;
      const arr = map.get(p.parentId) ?? [];
      arr.push(p);
      map.set(p.parentId, arr);
    }
    return map;
  }, [parts]);

  const list = useMemo(() => {
    const { search, kind, accountId, categoryId, from, to } = filters;
    return (transactions ?? []).filter((tx) => {
      if (tx.deleted) return false;
      if (kind !== "all" && tx.kind !== kind) return false;
      if (accountId) {
        const splitParts = partsByParent.get(tx.id) ?? [];
        const touches =
          tx.accountId === accountId ||
          tx.fromAccountId === accountId ||
          tx.toAccountId === accountId ||
          (tx.isSplit && splitParts.some((p) => p.accountId === accountId));
        if (!touches) return false;
      }
      if (categoryId) {
        const splitParts = partsByParent.get(tx.id) ?? [];
        const matches =
          tx.categoryId === categoryId ||
          (tx.isSplit && splitParts.some((p) => p.categoryId === categoryId));
        if (!matches) return false;
      }
      if (from && tx.date < from) return false;
      if (to && tx.date > to) return false;
      if (search) {
        const q = search.toLowerCase();
        const acct = accountById(tx.accountId)?.name.toLowerCase() ?? "";
        const fromAcct = accountById(tx.fromAccountId)?.name.toLowerCase() ?? "";
        const toAcct = accountById(tx.toAccountId)?.name.toLowerCase() ?? "";
        const cat = categoryById(tx.categoryId)?.name.toLowerCase() ?? "";
        const haystack =
          `${tx.name ?? ""} ${tx.note ?? ""} ${acct} ${fromAcct} ${toAcct} ${cat} ${(tx.tags ?? []).join(" ")}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [transactions, filters, accountById, categoryById, partsByParent]);

  // Group consecutive transactions by date so we can render a divider per day.
  const grouped = useMemo(() => {
    const groups: { date: string; items: Transaction[] }[] = [];
    for (const tx of list) {
      const last = groups[groups.length - 1];
      if (last && last.date === tx.date) last.items.push(tx);
      else groups.push({ date: tx.date, items: [tx] });
    }
    return groups;
  }, [list]);

  const accountCurrency = (id?: string) => accountById(id)?.currency ?? "USD";
  const activeCount = activeFilterCount(filters);

  const amountCell = (tx: Transaction) => {
    const rb = runningBalances?.get(tx.id);
    if (tx.isSplit) {
      return (
        <span className="font-medium whitespace-nowrap">
          {formatMoney(tx.splitTotal ?? 0, tx.currency ?? "USD", lng)}
        </span>
      );
    }
    switch (tx.kind) {
      case "income":
        return (
          <AmountWithBalance
            main={`+${formatMoney(tx.amount ?? 0, accountCurrency(tx.accountId), lng)}`}
            positive
            balance={rb?.single ? formatMoney(rb.single.balance, accountCurrency(rb.single.accountId), lng) : undefined}
            balanceLabel={accountById(rb?.single?.accountId)?.name}
          />
        );
      case "expense":
        return (
          <AmountWithBalance
            main={`−${formatMoney(tx.amount ?? 0, accountCurrency(tx.accountId), lng)}`}
            negative
            balance={rb?.single ? formatMoney(rb.single.balance, accountCurrency(rb.single.accountId), lng) : undefined}
            balanceLabel={accountById(rb?.single?.accountId)?.name}
          />
        );
      case "adjustment":
        return (
          <AmountWithBalance
            main={(tx.amount ?? 0) >= 0 ? `+${formatMoney(tx.amount ?? 0, accountCurrency(tx.accountId), lng)}` : formatMoney(tx.amount ?? 0, accountCurrency(tx.accountId), lng)}
            balance={rb?.single ? formatMoney(rb.single.balance, accountCurrency(rb.single.accountId), lng) : undefined}
            balanceLabel={accountById(rb?.single?.accountId)?.name}
          />
        );
      case "transfer":
        return (
          <div className="text-right">
            <div className="font-medium whitespace-nowrap">
              {formatMoney(tx.fromAmount ?? 0, accountCurrency(tx.fromAccountId), lng)}
              <span className="text-muted-foreground"> → </span>
              {formatMoney(tx.toAmount ?? 0, accountCurrency(tx.toAccountId), lng)}
            </div>
            {rb?.from && (
              <div className="text-xs text-muted-foreground">
                {t("tx.fromBalance", { account: accountById(rb.from.accountId)?.name, balance: formatMoney(rb.from.balance, accountCurrency(rb.from.accountId), lng) })}
              </div>
            )}
            {rb?.to && (
              <div className="text-xs text-muted-foreground">
                {t("tx.toBalance", { account: accountById(rb.to.accountId)?.name, balance: formatMoney(rb.to.balance, accountCurrency(rb.to.accountId), lng) })}
              </div>
            )}
          </div>
        );
    }
  };

  const detailCell = (tx: Transaction) => {
    const categoryName = subtypeById.get(tx.subtypeId ?? "")?.name;
    let title: string;
    if (tx.name) title = tx.name;
    else if (tx.isSplit) title = t("tx.split");
    else if (tx.kind === "transfer") title = t("tx.kind.transfer");
    else title = categoryName ?? t("common.uncategorized");

    return (
      <div>
        <div className="font-medium">{title}</div>
        {tx.name && categoryName && (
          <div className="text-xs text-muted-foreground">{categoryName}</div>
        )}
        {tx.isSplit && (
          <div className="text-xs text-muted-foreground">
            {(partsByParent.get(tx.id) ?? []).length} {t("tx.parts")}
          </div>
        )}
        {tx.kind === "adjustment" && (
          <div className="text-xs text-muted-foreground">{t("tx.adjustmentHint")}</div>
        )}
      </div>
    );
  };

  const accountCell = (tx: Transaction) => {
    if (tx.kind === "transfer") {
      return (
        <span className="text-sm text-muted-foreground">
          {accountById(tx.fromAccountId)?.name} → {accountById(tx.toAccountId)?.name}
        </span>
      );
    }
    return (
      <span className="text-sm text-muted-foreground">
        {accountById(tx.accountId)?.name ?? "—"}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {t("pages.transactions.title")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("pages.transactions.subtitle")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => navigate("/transactions/filters")}>
            <SlidersHorizontal className="h-4 w-4" />
            {t("tx.filters")}
            {activeCount > 0 && <Badge variant="secondary">{activeCount}</Badge>}
          </Button>
          <Button variant="outline" onClick={() => navigate("/recurring")}>
            <Repeat className="h-4 w-4" />
            {t("recurring.title")}
          </Button>
          <Button onClick={() => navigate("/transactions/new")}>
            <Plus className="h-4 w-4" />
            {t("tx.add")}
          </Button>
        </div>
      </div>

      {list.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            {t("tx.empty")}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("tx.details")}</TableHead>
                <TableHead className="hidden sm:table-cell">{t("common.account")}</TableHead>
                <TableHead className="text-right">{t("common.amount")}</TableHead>
                <TableHead className="w-20" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {grouped.map((g) => (
                <Fragment key={g.date}>
                  <TableRow className="border-b bg-muted/50 hover:bg-muted/50">
                    <TableCell colSpan={4} className="py-1.5 text-xs font-semibold text-muted-foreground">
                      {formatDate(g.date, lng, "PP")}
                    </TableCell>
                  </TableRow>
                  {g.items.map((tx) => {
                    const isOpen = expanded === tx.id;
                    return (
                      <Row
                        key={tx.id}
                        tx={tx}
                        isOpen={isOpen}
                        onToggle={() => setExpanded(isOpen ? null : tx.id)}
                        detailCell={detailCell(tx)}
                        accountCell={accountCell(tx)}
                        amountCell={amountCell(tx)}
                        onEdit={() => navigate(`/transactions/${tx.id}/edit`)}
                        onDelete={() => setDeleteTarget(tx)}
                        deleteLabel={t("common.delete")}
                        editLabel={t("common.edit")}
                        expandLabel={t("tx.expand")}
                        note={tx.note}
                        tags={tx.tags}
                        recurring={Boolean(tx.recurringId)}
                        recurringLabel={t("recurring.generated")}
                        parts={partsByParent.get(tx.id) ?? []}
                        accountById={accountById}
                        categoryById={categoryById}
                        subtypeById={subtypeById}
                        lng={lng}
                      />
                    );
                  })}
                </Fragment>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) void deleteTransaction(deleteTarget.id);
          setDeleteTarget(null);
        }}
        title={t("confirm.deleteTransactionTitle")}
        description={t("confirm.deleteTransactionMessage")}
        confirmLabel={t("common.delete")}
      />
    </div>
  );
}

function AmountWithBalance({
  main,
  balance,
  balanceLabel,
  positive,
  negative,
}: {
  main: string;
  balance?: string;
  balanceLabel?: string;
  positive?: boolean;
  negative?: boolean;
}) {
  return (
    <div className="text-right">
      <div
        className={
          positive
            ? "font-medium whitespace-nowrap text-emerald-600 dark:text-emerald-400"
            : negative
              ? "font-medium whitespace-nowrap text-red-600 dark:text-red-400"
              : "font-medium whitespace-nowrap"
        }
      >
        {main}
      </div>
      {balance !== undefined && (
        <div className="text-xs text-muted-foreground">
          {balanceLabel ? `${balanceLabel}: ` : ""}
          {balance}
        </div>
      )}
    </div>
  );
}

interface RowProps {
  tx: Transaction;
  isOpen: boolean;
  onToggle: () => void;
  detailCell: React.ReactNode;
  accountCell: React.ReactNode;
  amountCell: React.ReactNode;
  onEdit: () => void;
  onDelete: () => void;
  deleteLabel: string;
  editLabel: string;
  expandLabel: string;
  note?: string;
  tags?: string[];
  recurring: boolean;
  recurringLabel: string;
  parts: SplitPart[];
  accountById: (id: string | undefined) => Account | undefined;
  categoryById: (id: string | undefined) => Category | undefined;
  subtypeById: Map<string, Subtype>;
  lng: string;
}

function Row(props: RowProps) {
  const { tx, isOpen, onToggle } = props;
  return (
    <>
      <TableRow>
        <TableCell className="align-top">
          <div className="flex items-center gap-1">
            {tx.isSplit && (
              <button type="button" onClick={onToggle} aria-label={props.expandLabel} className="text-muted-foreground hover:text-foreground">
                {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              </button>
            )}
            {props.detailCell}
            {props.recurring && (
              <Badge variant="outline" className="ml-1 shrink-0">
                <Repeat className="h-3 w-3" />
                <span className="sr-only">{props.recurringLabel}</span>
              </Badge>
            )}
          </div>
          {props.note && <div className="mt-1 text-xs text-muted-foreground">{props.note}</div>}
          {props.tags && props.tags.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1">
              {props.tags.map((tag) => (
                <Badge key={tag} variant="secondary">{tag}</Badge>
              ))}
            </div>
          )}
        </TableCell>
        <TableCell className="hidden align-top sm:table-cell">{props.accountCell}</TableCell>
        <TableCell className="align-top">{props.amountCell}</TableCell>
        <TableCell className="align-top">
          <div className="flex justify-end gap-1">
            <Button variant="ghost" size="icon" onClick={props.onEdit} aria-label={props.editLabel}>
              <Pencil className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="icon" onClick={props.onDelete} aria-label={props.deleteLabel}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </TableCell>
      </TableRow>
      {tx.isSplit && isOpen && (
        <TableRow className="bg-muted/40">
          <TableCell colSpan={4} className="p-0">
            <div className="divide-y px-4 py-2">
              {props.parts.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground">{props.accountById(p.accountId)?.name}</span>
                    <span className="text-muted-foreground">·</span>
                    <span>
                      {props.subtypeById.get(p.subtypeId ?? "")?.name ??
                        props.categoryById(p.categoryId)?.name ??
                        "—"}
                    </span>
                  </div>
                  <span className={p.kind === "income" ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}>
                    {p.kind === "income" ? "+" : "−"}
                    {formatMoney(p.amount, props.accountById(p.accountId)?.currency ?? "USD", props.lng)}
                  </span>
                </div>
              ))}
            </div>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}
