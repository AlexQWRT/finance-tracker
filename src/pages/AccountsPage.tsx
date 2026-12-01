import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ArchiveRestore,
  Banknote,
  CreditCard,
  Landmark,
  Pencil,
  Plus,
  Scale,
  TrendingUp,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useLiveQuery } from "@/hooks/useLiveQuery";
import { useAccounts } from "@/hooks/useAccounts";
import { useBaseCurrency } from "@/hooks/useBaseCurrency";
import {
  archiveAccount,
  createAccount,
  unarchiveAccount,
  updateAccount,
} from "@/services/accounts";
import { createAdjustment } from "@/services/transactions";
import { convertTo } from "@/services/balance";
import { formatMoney } from "@/lib/dates";
import { round2 } from "@/lib/money";
import { CURRENCIES } from "@/lib/currencies";
import type { Account, AccountKind } from "@/types";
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

const KIND_ICON: Record<AccountKind, LucideIcon> = {
  cash: Banknote,
  bank: Landmark,
  card: CreditCard,
  investment: TrendingUp,
  other: Wallet,
};

const KIND_KEYS: AccountKind[] = ["cash", "bank", "card", "investment", "other"];

interface AccountFormState {
  name: string;
  currency: string;
  kind: AccountKind;
  initialBalance: string;
  color: string;
}

const EMPTY_FORM: AccountFormState = {
  name: "",
  currency: "USD",
  kind: "cash",
  initialBalance: "0",
  color: "#0f172a",
};

export default function AccountsPage() {
  const { t, i18n } = useTranslation();
  const lng = i18n.language;
  const { accounts, balances } = useAccounts(true);
  const base = useBaseCurrency();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Account | null>(null);
  const [form, setForm] = useState<AccountFormState>(EMPTY_FORM);
  const [showArchived, setShowArchived] = useState(false);

  const [reconcileOpen, setReconcileOpen] = useState(false);
  const [reconcileAccount, setReconcileAccount] = useState<Account | null>(null);
  const [reconcileTarget, setReconcileTarget] = useState("");

  const visible = useMemo(
    () => accounts.filter((a) => showArchived || !a.archived),
    [accounts, showArchived]
  );

  const summary = useLiveQuery(async () => {
    let sum = 0;
    let incomplete = false;
    for (const a of visible) {
      if (a.archived) continue;
      const bal = balances.get(a.id) ?? a.initialBalance;
      const c = await convertTo(bal, a.currency, base);
      sum += c.value;
      if (!c.converted) incomplete = true;
    }
    return { sum, incomplete };
  }, [visible, balances, base]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEdit = (a: Account) => {
    setEditing(a);
    setForm({
      name: a.name,
      currency: a.currency,
      kind: a.kind,
      initialBalance: String(a.initialBalance),
      color: a.color ?? "#0f172a",
    });
    setDialogOpen(true);
  };

  const save = async () => {
    const payload = {
      name: form.name.trim() || t("accounts.unnamed"),
      currency: form.currency,
      kind: form.kind,
      initialBalance: Number(form.initialBalance) || 0,
      color: form.color,
    };
    if (editing) {
      await updateAccount(editing.id, payload);
    } else {
      await createAccount({ ...payload, archived: false });
    }
    setDialogOpen(false);
  };

  const openReconcile = (a: Account) => {
    setReconcileAccount(a);
    setReconcileTarget(String(balances.get(a.id) ?? a.initialBalance));
    setReconcileOpen(true);
  };

  const saveReconcile = async () => {
    if (!reconcileAccount) return;
    const target = Number(reconcileTarget) || 0;
    const current = balances.get(reconcileAccount.id) ?? reconcileAccount.initialBalance;
    const delta = round2(target - current);
    if (delta !== 0) {
      await createAdjustment({
        accountId: reconcileAccount.id,
        amount: delta,
        currency: reconcileAccount.currency,
        date: new Date().toISOString().slice(0, 10),
        note: t("accounts.correctionNote"),
      });
    }
    setReconcileOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {t("pages.accounts.title")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("pages.accounts.subtitle")}
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" />
          {t("accounts.add")}
        </Button>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            {t("accounts.totalBalance")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-semibold">
            {summary ? formatMoney(summary.sum, base, lng) : formatMoney(0, base, lng)}
          </div>
          {summary?.incomplete && (
            <p className="mt-1 text-xs text-muted-foreground">{t("accounts.unconverted")}</p>
          )}
        </CardContent>
      </Card>

      <div className="flex items-center justify-between">
        <span className="text-sm text-muted-foreground">
          {t("accounts.count", { count: visible.length })}
        </span>
        <Button variant="ghost" size="sm" onClick={() => setShowArchived((v) => !v)}>
          {showArchived ? t("accounts.hideArchived") : t("accounts.showArchived")}
        </Button>
      </div>

      {visible.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            {t("accounts.empty")}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((a) => {
            const Icon = KIND_ICON[a.kind];
            const latest = balances.get(a.id) ?? a.initialBalance;
            return (
              <Card key={a.id} className={a.archived ? "opacity-60" : ""}>
                <CardContent className="pt-6">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <span
                        className="flex h-9 w-9 items-center justify-center rounded-lg"
                        style={{ backgroundColor: a.color ?? "#0f172a" }}
                      >
                        <Icon className="h-4 w-4 text-white" />
                      </span>
                      <div>
                        <div className="font-medium">{a.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {t(`account.kind.${a.kind}`)} · {a.currency}
                        </div>
                      </div>
                    </div>
                    {a.archived && <Badge variant="secondary">{t("common.archived")}</Badge>}
                  </div>

                  <div className="mt-4 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">{t("accounts.latestBalance")}</span>
                      <span className="text-lg font-semibold">{formatMoney(latest, a.currency, lng)}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-muted-foreground">{t("accounts.initialBalance")}</span>
                      <span className="text-xs text-muted-foreground">
                        {formatMoney(a.initialBalance, a.currency, lng)}
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => openEdit(a)}>
                      <Pencil className="h-3 w-3" />
                      {t("common.edit")}
                    </Button>
                    {a.archived ? (
                      <Button variant="outline" size="sm" onClick={() => unarchiveAccount(a.id)}>
                        <ArchiveRestore className="h-3 w-3" />
                        {t("common.restore")}
                      </Button>
                    ) : (
                      <>
                        <Button variant="outline" size="sm" onClick={() => openReconcile(a)}>
                          <Scale className="h-3 w-3" />
                          {t("accounts.setBalance")}
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => archiveAccount(a.id)}>
                          {t("common.archive")}
                        </Button>
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={editing ? t("accounts.editTitle") : t("accounts.addTitle")}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="acc-name">{t("common.name")}</Label>
            <Input
              id="acc-name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              autoFocus
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="acc-currency">{t("common.currency")}</Label>
              <Select
                id="acc-currency"
                value={form.currency}
                onChange={(e) => setForm({ ...form, currency: e.target.value })}
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="acc-kind">{t("common.kind")}</Label>
              <Select
                id="acc-kind"
                value={form.kind}
                onChange={(e) => setForm({ ...form, kind: e.target.value as AccountKind })}
              >
                {KIND_KEYS.map((k) => (
                  <option key={k} value={k}>
                    {t(`account.kind.${k}`)}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="acc-balance">{t("accounts.initialBalance")}</Label>
              <Input
                id="acc-balance"
                type="number"
                step="0.01"
                value={form.initialBalance}
                onChange={(e) => setForm({ ...form, initialBalance: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="acc-color">{t("common.color")}</Label>
              <input
                id="acc-color"
                type="color"
                value={form.color}
                onChange={(e) => setForm({ ...form, color: e.target.value })}
                className="h-9 w-full cursor-pointer rounded-md border border-input bg-transparent"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit">{t("common.save")}</Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={reconcileOpen}
        onClose={() => setReconcileOpen(false)}
        title={t("accounts.setBalance")}
        description={t("accounts.setBalanceHint")}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void saveReconcile();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="reconcile-target">{t("accounts.latestBalance")}</Label>
            <Input
              id="reconcile-target"
              type="number"
              step="0.01"
              value={reconcileTarget}
              onChange={(e) => setReconcileTarget(e.target.value)}
              autoFocus
            />
            {reconcileAccount && (
              <p className="text-xs text-muted-foreground">
                {t("accounts.currentBalance")}:{" "}
                {formatMoney(
                  balances.get(reconcileAccount.id) ?? reconcileAccount.initialBalance,
                  reconcileAccount.currency,
                  lng
                )}
              </p>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setReconcileOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit">{t("common.save")}</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
