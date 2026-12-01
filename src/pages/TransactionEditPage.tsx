import { useEffect, useMemo, useRef, useState } from "react";
import {
  useBlocker,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useLiveQuery } from "@/hooks/useLiveQuery";
import { db } from "@/db/db";
import { useAccounts } from "@/hooks/useAccounts";
import { useCategories } from "@/hooks/useCategories";
import { useBaseCurrency } from "@/hooks/useBaseCurrency";
import {
  createAdjustment,
  createSplit,
  createTransaction,
  createTransfer,
  listSplitParts,
  updateSplit,
  updateTransaction,
} from "@/services/transactions";
import {
  createRecurring,
  generateRecurring,
  updateRecurring,
} from "@/services/recurring";
import { fetchLiveRate } from "@/services/fx";
import { formatMoney } from "@/lib/dates";
import { div, round2 } from "@/lib/money";
import type { RecurrenceFrequency, Transaction, TxKind } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { CategoryPicker } from "@/components/CategoryPicker";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

const today = () => new Date().toISOString().slice(0, 10);

const FREQUENCIES: RecurrenceFrequency[] = ["daily", "weekly", "monthly", "yearly"];

interface Block {
  accountId: string;
  subtypeId: string;
  amount: string;
}

const emptyBlock = (subtypeId = ""): Block => ({ accountId: "", subtypeId, amount: "" });

export default function TransactionEditPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { t, i18n } = useTranslation();
  const lng = i18n.language;
  const { accounts, byId: accountById } = useAccounts();
  const { categories, subtypes, allSubtypes } = useCategories();
  const base = useBaseCurrency();

  const isRecurring = location.pathname.startsWith("/recurring");
  const isEdit = Boolean(id);
  // Explicit exit target (used instead of `navigate(-1)`, which bypasses the
  // router blocker — see the note above).
  const listPath = isRecurring ? "/recurring" : "/transactions";

  const editingTx = useLiveQuery(
    () => (id && !isRecurring ? db.transactions.get(id) : undefined),
    [id, isRecurring]
  );
  const editingRec = useLiveQuery(
    () => (id && isRecurring ? db.recurring.get(id) : undefined),
    [id, isRecurring]
  );
  const editingParts = useLiveQuery(
    () => (id && !isRecurring ? listSplitParts(id) : []),
    [id, isRecurring]
  );

  const [kind, setKind] = useState<TxKind>("expense");
  const [name, setName] = useState("");
  const [blocks, setBlocks] = useState<Block[]>([emptyBlock()]);
  const [fromAccountId, setFromAccountId] = useState("");
  const [toAccountId, setToAccountId] = useState("");
  const [fromAmount, setFromAmount] = useState("");
  const [toAmount, setToAmount] = useState("");
  const [exchangeRate, setExchangeRate] = useState("1");
  const [fee, setFee] = useState("0");
  const [date, setDate] = useState(today());
  const [note, setNote] = useState("");
  const [tags, setTags] = useState("");
  const [suggestions, setSuggestions] = useState<Transaction[]>([]);
  const [fxBusy, setFxBusy] = useState(false);
  const [fxError, setFxError] = useState(false);

  // Recurrence state.
  const [repeat, setRepeat] = useState(false);
  const [frequency, setFrequency] = useState<RecurrenceFrequency>("monthly");
  const [interval, setInterval] = useState("1");
  const [startDate, setStartDate] = useState(today());
  const [endDate, setEndDate] = useState("");

  // Unsaved-changes tracking. `dirtyRef` mirrors `dirty` so the navigation
  // blocker can read the current value synchronously (before React re-renders).
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  const markDirty = () => {
    if (!dirtyRef.current) {
      dirtyRef.current = true;
      setDirty(true);
    }
  };
  const resetDirty = () => {
    dirtyRef.current = false;
    setDirty(false);
  };

  // Reset the dirty flag when switching between records (new vs edit, or a
  // different id). Data loads (editingTx/editingRec) must NOT reset it.
  useEffect(() => {
    resetDirty();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isRecurring]);

  // Warn on tab close/reload when there are unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  // Block in-app navigation while the form has unsaved changes. Note: this
  // only fires for string-path navigation and the browser back button —
  // `navigate(-1)` (numeric) bypasses the router blocker, so the back/cancel
  // buttons below navigate to an explicit list path instead.
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirtyRef.current && currentLocation.pathname !== nextLocation.pathname
  );

  const paramKind = searchParams.get("kind");
  const initialKind: TxKind =
    paramKind === "income" || paramKind === "expense" || paramKind === "transfer"
      ? paramKind
      : "expense";

  const subtypeById = useMemo(
    () => new Map(allSubtypes.map((s) => [s.id, s])),
    [allSubtypes]
  );
  const categoryOfSubtype = (subtypeId: string) =>
    subtypeById.get(subtypeId)?.categoryId;

  // The non-deletable "Other" subtype is preselected for new transactions.
  const defaultSubtype = (k: "income" | "expense"): string => {
    const cat = categories.find((c) => c.kind === k && c.system);
    if (!cat) return "";
    return (subtypes.get(cat.id) ?? []).find((s) => s.system)?.id ?? "";
  };
  const defaultSubtypeId = useMemo(
    () => (kind === "income" || kind === "expense" ? defaultSubtype(kind) : ""),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [categories, subtypes, kind]
  );

  const accountCurrency = (aid: string | undefined) =>
    accountById(aid)?.currency ?? base;

  // Reset/prefill the form whenever the editing record (or mode) changes.
  useEffect(() => {
    const source = isRecurring ? editingRec : editingTx;
    if (isEdit && !source) return; // still loading

    const k = source?.kind ?? initialKind;
    setKind(k);
    setName(source?.name ?? "");
    setFromAccountId(source?.fromAccountId ?? "");
    setToAccountId(source?.toAccountId ?? "");
    setFromAmount(source?.fromAmount != null ? String(source.fromAmount) : "");
    setToAmount(source?.toAmount != null ? String(source.toAmount) : "");
    setExchangeRate(source?.exchangeRate != null ? String(source.exchangeRate) : "1");
    setFee(source?.fee != null ? String(source.fee) : "0");
    setDate(isRecurring ? today() : (editingTx?.date ?? today()));
    setNote(source?.note ?? "");
    setTags((source?.tags ?? []).join(", "));
    setSuggestions([]);
    setFxError(false);

    setRepeat(isRecurring || Boolean(editingRec));
    setFrequency(editingRec?.frequency ?? "monthly");
    setInterval(editingRec?.interval != null ? String(editingRec.interval) : "1");
    setStartDate(editingRec?.startDate ?? today());
    setEndDate(editingRec?.endDate ?? "");

    if (k === "transfer") {
      setBlocks([emptyBlock()]);
    } else if (isRecurring && editingRec?.parts?.length) {
      setBlocks(
        editingRec.parts.map((p) => ({
          accountId: p.accountId,
          subtypeId: p.subtypeId ?? "",
          amount: String(p.amount),
        }))
      );
    } else if (!isRecurring && editingTx?.isSplit) {
      const existing = editingParts ?? [];
      setBlocks(
        existing.length
          ? existing.map((p) => ({
              accountId: p.accountId,
              subtypeId: p.subtypeId ?? "",
              amount: String(p.amount),
            }))
          : [emptyBlock(), emptyBlock()]
      );
    } else {
      setBlocks([
        {
          accountId: source?.accountId ?? "",
          // For a brand-new transaction, preselect the system "Other" subtype so
          // the category is never left empty. Edits keep the saved subtype.
          subtypeId: source?.subtypeId ?? (source ? "" : defaultSubtypeId),
          amount: source?.amount != null ? String(source.amount) : "",
        },
      ]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingTx, editingRec, editingParts, isEdit, isRecurring, initialKind]);

  // Fill in the default category on new transactions once categories load.
  // Runs *after* the reset/prefill effect above so the reset cannot overwrite
  // the preselected "Other" subtype on mount (fixes a race where new
  // transactions were left with an empty category).
  useEffect(() => {
    if (isEdit || !defaultSubtypeId) return;
    if (kind !== "income" && kind !== "expense") return;
    setBlocks((prev) => prev.map((b) => (b.subtypeId ? b : { ...b, subtypeId: defaultSubtypeId })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultSubtypeId, isEdit, kind]);

  // ---- name autocomplete (resolves type first, then fills fields) ---------
  const suggestionAmount = (tx: Transaction): string => {
    switch (tx.kind) {
      case "income":
        return `+${formatMoney(tx.amount ?? 0, accountCurrency(tx.accountId ?? ""), lng)}`;
      case "expense":
        return `−${formatMoney(tx.amount ?? 0, accountCurrency(tx.accountId ?? ""), lng)}`;
      case "transfer":
        return `${formatMoney(tx.fromAmount ?? 0, accountCurrency(tx.fromAccountId ?? ""), lng)} → ${formatMoney(tx.toAmount ?? 0, accountCurrency(tx.toAccountId ?? ""), lng)}`;
      case "adjustment":
        return formatMoney(tx.amount ?? 0, accountCurrency(tx.accountId ?? ""), lng);
    }
  };

  const onNameChange = async (v: string) => {
    markDirty();
    setName(v);
    if (v.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    const q = v.trim().toLowerCase();
    const all = await db.transactions
      .filter((x) => Boolean(x.name && x.name.toLowerCase().includes(q) && !x.deleted))
      .limit(50)
      .toArray();
    const compatible = isEdit && !isRecurring ? all.filter((x) => x.kind === kind) : all;
    const seen = new Set<string>();
    const dedup: Transaction[] = [];
    for (const x of compatible) {
      const n = (x.name ?? "").trim().toLowerCase();
      if (!n || seen.has(n)) continue;
      seen.add(n);
      dedup.push(x);
    }
    setSuggestions(dedup.slice(0, 6));
  };

  const applySuggestion = async (tx: Transaction) => {
    markDirty();
    setName(tx.name ?? "");
    setTags((tx.tags ?? []).join(", "));
    setSuggestions([]);
    setKind(tx.kind);

    if (tx.kind === "transfer") {
      setFromAccountId(tx.fromAccountId ?? "");
      setToAccountId(tx.toAccountId ?? "");
      setFromAmount(tx.fromAmount != null ? String(tx.fromAmount) : "");
      setToAmount(tx.toAmount != null ? String(tx.toAmount) : "");
      setExchangeRate(tx.exchangeRate != null ? String(tx.exchangeRate) : "1");
      setFee(tx.fee != null ? String(tx.fee) : "0");
    } else if (tx.isSplit) {
      const existing = await listSplitParts(tx.id);
      setBlocks(
        existing.length
          ? existing.map((p) => ({
              accountId: p.accountId,
              subtypeId: p.subtypeId ?? "",
              amount: String(p.amount),
            }))
          : [emptyBlock(), emptyBlock()]
      );
    } else {
      setBlocks([
        {
          accountId: tx.accountId ?? "",
          subtypeId: tx.subtypeId ?? "",
          amount: tx.amount != null ? String(tx.amount) : "",
        },
      ]);
    }
  };

  // ---- transfer rate helpers ----------------------------------------------
  const onFromAmount = (v: string) => {
    markDirty();
    setFromAmount(v);
    const fa = Number(v);
    const rate = Number(exchangeRate);
    if (fa > 0 && rate > 0) setToAmount(String(round2(div(fa, rate))));
  };
  const onToAmount = (v: string) => {
    markDirty();
    setToAmount(v);
    const ta = Number(v);
    const fa = Number(fromAmount);
    if (ta > 0 && fa > 0) setExchangeRate(String(round2(div(fa, ta))));
  };
  const onRate = (v: string) => {
    markDirty();
    setExchangeRate(v);
    const fa = Number(fromAmount);
    const rate = Number(v);
    if (fa > 0 && rate > 0) setToAmount(String(round2(div(fa, rate))));
  };
  const fetchRate = async () => {
    const from = accountCurrency(fromAccountId);
    const to = accountCurrency(toAccountId);
    if (!from || !to) return;
    markDirty();
    setFxBusy(true);
    setFxError(false);
    try {
      const rate = await fetchLiveRate(from, to);
      setExchangeRate(String(rate));
      const fa = Number(fromAmount);
      if (fa > 0) setToAmount(String(round2(div(fa, rate))));
    } catch {
      setFxError(true);
    } finally {
      setFxBusy(false);
    }
  };

  const parsedTags = tags.split(",").map((s) => s.trim()).filter(Boolean);
  const common = {
    name: name.trim() || undefined,
    date: date || today(),
    note: note.trim() || undefined,
    tags: parsedTags,
  };

  const validBlocks = blocks.filter((b) => b.accountId && Number(b.amount) > 0);
  const splitTotal = blocks.reduce((sum, b) => sum + (Number(b.amount) || 0), 0);
  const splitCurrency = accountCurrency(blocks[0]?.accountId) || base;

  const save = async () => {
    const recur = isRecurring || repeat;

    if (recur && kind !== "adjustment") {
      const recurBase = {
        kind: kind as "income" | "expense" | "transfer",
        name: name.trim() || undefined,
        note: note.trim() || undefined,
        tags: parsedTags,
        frequency,
        interval: Math.max(1, Number(interval) || 1),
        startDate: startDate || today(),
        endDate: endDate || undefined,
        active: editingRec?.active ?? true,
      };

      if (kind === "transfer") {
        const payload = {
          ...recurBase,
          fromAccountId,
          toAccountId,
          fromAmount: Number(fromAmount) || 0,
          toAmount: Number(toAmount) || 0,
          exchangeRate: Number(exchangeRate) || 1,
          fee: Number(fee) || undefined,
          currency: accountCurrency(fromAccountId),
        };
        if (isEdit && isRecurring) await updateRecurring(id!, payload);
        else await createRecurring(payload);
      } else if (validBlocks.length >= 2) {
        const payload = {
          ...recurBase,
          currency: splitCurrency,
          parts: validBlocks.map((b) => ({
            accountId: b.accountId,
            categoryId: categoryOfSubtype(b.subtypeId),
            subtypeId: b.subtypeId || undefined,
            amount: Number(b.amount) || 0,
            kind: kind as "income" | "expense",
          })),
        };
        if (isEdit && isRecurring) await updateRecurring(id!, payload);
        else await createRecurring(payload);
      } else {
        const b = validBlocks[0];
        const payload = {
          ...recurBase,
          accountId: b?.accountId,
          categoryId: categoryOfSubtype(b?.subtypeId ?? ""),
          subtypeId: b?.subtypeId || undefined,
          amount: Number(b?.amount) || 0,
          currency: accountCurrency(b?.accountId),
        };
        if (isEdit && isRecurring) await updateRecurring(id!, payload);
        else await createRecurring(payload);
      }

      await generateRecurring();
      resetDirty();
      navigate("/recurring");
      return;
    }

    // Ordinary transaction.
    if (kind === "transfer") {
      const payload = {
        fromAccountId,
        toAccountId,
        fromAmount: Number(fromAmount) || 0,
        toAmount: Number(toAmount) || 0,
        exchangeRate: Number(exchangeRate) || 1,
        fee: Number(fee) || undefined,
        currency: accountCurrency(fromAccountId),
        ...common,
      };
      if (isEdit) await updateTransaction(id!, payload);
      else await createTransfer(payload);
    } else if (kind === "adjustment") {
      const b = blocks[0];
      const payload = {
        accountId: b.accountId,
        amount: Number(b.amount) || 0,
        currency: accountCurrency(b.accountId),
        ...common,
      };
      if (isEdit) await updateTransaction(id!, { ...payload, kind: "adjustment" });
      else await createAdjustment(payload);
    } else if (validBlocks.length >= 2) {
      const payload = {
        kind: kind as "income" | "expense",
        date: common.date,
        note: common.note,
        name: common.name,
        currency: splitCurrency,
        parts: validBlocks.map((b) => ({
          accountId: b.accountId,
          categoryId: categoryOfSubtype(b.subtypeId),
          subtypeId: b.subtypeId || undefined,
          amount: Number(b.amount) || 0,
        })),
      };
      if (isEdit) await updateSplit(id!, payload);
      else await createSplit(payload);
    } else {
      const b = validBlocks[0];
      const payload = {
        kind: kind as "income" | "expense",
        accountId: b?.accountId,
        categoryId: categoryOfSubtype(b?.subtypeId ?? ""),
        subtypeId: b?.subtypeId || undefined,
        amount: Number(b?.amount) || 0,
        currency: accountCurrency(b?.accountId),
        ...common,
      };
      if (isEdit) await updateTransaction(id!, payload);
      else await createTransaction(payload);
    }
    resetDirty();
    navigate("/transactions");
  };

  const updateBlock = (i: number, patch: Partial<Block>) => {
    markDirty();
    setBlocks((prev) => prev.map((b, idx) => (idx === i ? { ...b, ...patch } : b)));
  };

  const canSwitchKind =
    isRecurring || !isEdit || (editingTx && editingTx.kind !== "adjustment");

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => navigate(listPath)} aria-label={t("common.back")}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {isRecurring
              ? isEdit
                ? t("recurring.editTitle")
                : t("recurring.addTitle")
              : isEdit
                ? t("tx.editTitle")
                : t("tx.new.title")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isRecurring ? t("recurring.subtitle") : t("tx.new.subtitle")}
          </p>
        </div>
      </div>

      <div className="space-y-4">
        {/* Kind selector (no separate split type) */}
        {canSwitchKind && (
          <div className="flex flex-wrap gap-2">
            {(["income", "expense", "transfer"] as const).map((k) => (
              <Button
                key={k}
                type="button"
                size="sm"
                variant={kind === k ? "default" : "outline"}
                onClick={() => {
                  markDirty();
                  setKind(k);
                  if (k === "income" || k === "expense") {
                    setBlocks((prev) => prev.map((b) => ({ ...b, subtypeId: defaultSubtype(k) })));
                  }
                }}
              >
                {t(`tx.kind.${k}`)}
              </Button>
            ))}
          </div>
        )}
        {!canSwitchKind && (
          <div className="text-sm font-medium">
            {t(`tx.kind.${kind}`)}
            {kind === "adjustment" && (
              <span className="ml-2 text-xs text-muted-foreground">{t("tx.adjustmentHint")}</span>
            )}
          </div>
        )}

        {/* Name + autocomplete */}
        <div className="relative space-y-1.5">
          <Label htmlFor="tx-name">{t("tx.name")}</Label>
          <Input
            id="tx-name"
            value={name}
            onChange={(e) => void onNameChange(e.target.value)}
            placeholder={t("tx.namePlaceholder")}
          />
          {suggestions.length > 0 && (
            <div className="absolute z-20 mt-1 w-full rounded-md border bg-popover text-popover-foreground shadow-lg">
              {suggestions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-accent"
                  onClick={() => void applySuggestion(s)}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-medium">{s.name}</span>
                    <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                      {t(`tx.kind.${s.kind}`)}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {suggestionAmount(s)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Transfer fields */}
        {kind === "transfer" && (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="tx-from">{t("tx.from")}</Label>
                <Select id="tx-from" value={fromAccountId} onChange={(e) => { markDirty(); setFromAccountId(e.target.value); }}>
                  <option value="">{t("common.select")}</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tx-to">{t("tx.to")}</Label>
                <Select id="tx-to" value={toAccountId} onChange={(e) => { markDirty(); setToAccountId(e.target.value); }}>
                  <option value="">{t("common.select")}</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>
                  ))}
                </Select>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="tx-from-amount">{t("tx.fromAmount")}</Label>
                <Input id="tx-from-amount" type="number" step="0.01" value={fromAmount} onChange={(e) => onFromAmount(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tx-to-amount">{t("tx.toAmount")}</Label>
                <Input id="tx-to-amount" type="number" step="0.01" value={toAmount} onChange={(e) => onToAmount(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tx-rate">{t("tx.exchangeRate")}</Label>
                <div className="flex gap-1">
                  <Input id="tx-rate" type="number" step="0.0001" value={exchangeRate} onChange={(e) => onRate(e.target.value)} />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => void fetchRate()}
                    disabled={fxBusy || !fromAccountId || !toAccountId}
                    aria-label={t("tx.fetchRate")}
                  >
                    <RefreshCw className={fxBusy ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
                  </Button>
                </div>
                {fxError && <p className="text-xs text-destructive">{t("tx.fxFailed")}</p>}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tx-fee">{t("tx.fee")}</Label>
              <Input id="tx-fee" type="number" step="0.01" value={fee} onChange={(e) => { markDirty(); setFee(e.target.value); }} />
            </div>
          </div>
        )}

        {/* Income/expense/adjustment: account + category + amount blocks */}
        {(kind === "income" || kind === "expense" || kind === "adjustment") && (
          <div className="space-y-3">
            {kind === "adjustment" ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="tx-adjustment-account">{t("common.account")}</Label>
                  <Select id="tx-adjustment-account" value={blocks[0].accountId} onChange={(e) => updateBlock(0, { accountId: e.target.value })}>
                    <option value="">{t("common.select")}</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="tx-adjustment-amount">{t("common.amount")}</Label>
                  <Input id="tx-adjustment-amount" type="number" step="0.01" value={blocks[0].amount} onChange={(e) => updateBlock(0, { amount: e.target.value })} />
                </div>
              </div>
            ) : (
              <>
                {blocks.map((b, i) => (
                  <div key={i} className="rounded-lg border p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-medium text-muted-foreground">
                        {blocks.length > 1 ? `#${i + 1}` : ""}
                      </span>
                      {blocks.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => { markDirty(); setBlocks((prev) => prev.filter((_, idx) => idx !== i)); }}
                          aria-label={t("common.delete")}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor={`tx-block-account-${i}`}>{t("common.account")}</Label>
                        <Select id={`tx-block-account-${i}`} value={b.accountId} onChange={(e) => updateBlock(i, { accountId: e.target.value })}>
                          <option value="">{t("common.select")}</option>
                          {accounts.map((a) => (
                            <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>
                          ))}
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor={`tx-block-amount-${i}`}>{t("common.amount")}</Label>
                        <Input id={`tx-block-amount-${i}`} type="number" step="0.01" value={b.amount} onChange={(e) => updateBlock(i, { amount: e.target.value })} />
                      </div>
                      <div className="space-y-1.5 sm:col-span-2">
                        <Label>{t("common.category")}</Label>
                        <CategoryPicker
                          kind={kind as "income" | "expense"}
                          value={b.subtypeId}
                          onChange={(subtypeId) => updateBlock(i, { subtypeId })}
                        />
                      </div>
                    </div>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => { markDirty(); setBlocks((prev) => [...prev, emptyBlock(defaultSubtypeId)]); }}
                >
                  <Plus className="h-3 w-3" />
                  {t("tx.split")}
                </Button>
              </>
            )}
          </div>
        )}

        {/* Split total */}
        {(kind === "income" || kind === "expense") && blocks.length > 1 && (
          <div className="flex items-center justify-between rounded-lg bg-muted px-3 py-2">
            <span className="text-sm text-muted-foreground">{t("tx.splitTotal")}</span>
            <span className="text-sm font-semibold">{formatMoney(splitTotal, splitCurrency, lng)}</span>
          </div>
        )}

        {/* Common: date, tags, note */}
        <div className="grid gap-4 sm:grid-cols-2">
          {!(isRecurring || repeat) && (
            <div className="space-y-1.5">
              <Label htmlFor="tx-date">{t("common.date")}</Label>
              <Input id="tx-date" type="date" value={date} onChange={(e) => { markDirty(); setDate(e.target.value); }} />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="tx-tags">{t("common.tags")}</Label>
            <Input id="tx-tags" value={tags} placeholder={t("tx.tagsPlaceholder")} onChange={(e) => { markDirty(); setTags(e.target.value); }} />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="tx-note">{t("common.note")}</Label>
          <Textarea id="tx-note" value={note} onChange={(e) => { markDirty(); setNote(e.target.value); }} />
        </div>

        {/* Repeat toggle + recurrence */}
        {!isRecurring && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={repeat}
              onChange={(e) => { markDirty(); setRepeat(e.target.checked); }}
              className="h-4 w-4"
            />
            {t("recurring.makeRepeating")}
          </label>
        )}
        {(isRecurring || repeat) && (
          <div className="rounded-lg border p-3">
            <div className="mb-3 text-sm font-medium">{t("recurring.schedule")}</div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="tx-frequency">{t("recurring.frequency")}</Label>
                <Select id="tx-frequency" value={frequency} onChange={(e) => { markDirty(); setFrequency(e.target.value as RecurrenceFrequency); }}>
                  {FREQUENCIES.map((f) => (
                    <option key={f} value={f}>{t(`recurring.freq.${f}`)}</option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tx-interval">{t("recurring.interval")}</Label>
                <Input id="tx-interval" type="number" min="1" step="1" value={interval} onChange={(e) => { markDirty(); setInterval(e.target.value); }} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tx-start-date">{t("recurring.startDate")}</Label>
                <Input id="tx-start-date" type="date" value={startDate} onChange={(e) => { markDirty(); setStartDate(e.target.value); }} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tx-end-date">{t("recurring.endDate")}</Label>
                <Input id="tx-end-date" type="date" value={endDate} onChange={(e) => { markDirty(); setEndDate(e.target.value); }} />
              </div>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2 scroll-mb-24">
          <Button type="button" variant="outline" onClick={() => navigate(listPath)}>
            {t("common.cancel")}
          </Button>
          <Button
            onClick={() => void save()}
            disabled={
              (kind === "income" || kind === "expense" || kind === "adjustment") && validBlocks.length < 1
            }
          >
            {t("common.save")}
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={blocker.state === "blocked"}
        onClose={() => blocker.reset?.()}
        onConfirm={() => blocker.proceed?.()}
        title={t("confirm.unsavedTitle")}
        description={t("confirm.unsavedMessage")}
        confirmLabel={t("confirm.discard")}
        cancelLabel={t("confirm.stay")}
      />
    </div>
  );
}
