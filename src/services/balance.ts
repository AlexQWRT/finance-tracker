import Decimal from "decimal.js";
import { db } from "@/db/db";
import type { Account, Transaction } from "@/types";
import { getRate } from "./fx";
import { money, mul, round2 } from "@/lib/money";

/**
 * Account balance is always **derived** (never stored) to avoid drift:
 * initialBalance + income − expense +/− transfers +/− split parts, all in the
 * account's own currency. All arithmetic is done via Decimal.js to avoid
 * binary floating-point error.
 */

/** Compute balances for every account in a single pass over the tables. */
export async function computeBalances(
  accounts: Account[]
): Promise<Map<string, number>> {
  const [transactions, parts] = await Promise.all([
    db.transactions.toArray(),
    db.splitParts.toArray(),
  ]);

  const map = new Map<string, Decimal>();
  for (const a of accounts) map.set(a.id, money(a.initialBalance));

  const add = (id: string | undefined, delta: Decimal) => {
    if (!id || !map.has(id)) return;
    map.set(id, map.get(id)!.plus(delta));
  };

  for (const t of transactions) {
    if (t.deleted || t.isSplit) continue; // split parts handled below
    switch (t.kind) {
      case "income":
        add(t.accountId, money(t.amount));
        break;
      case "expense":
        add(t.accountId, money(t.amount).neg());
        break;
      case "transfer":
        // The fee is an extra deduction on the source account (PLAN §5.4).
        add(t.fromAccountId, money(t.fromAmount).plus(money(t.fee)).neg());
        add(t.toAccountId, money(t.toAmount));
        break;
      case "adjustment":
        add(t.accountId, money(t.amount));
        break;
    }
  }

  for (const p of parts) {
    if (p.deleted) continue;
    add(p.accountId, p.kind === "income" ? money(p.amount) : money(p.amount).neg());
  }

  return new Map([...map].map(([k, v]) => [k, round2(v)]));
}

export async function computeAccountBalance(account: Account): Promise<number> {
  const balances = await computeBalances([account]);
  return balances.get(account.id) ?? account.initialBalance;
}

// ---------------------------------------------------------------------------
// Cross-currency conversion (PLAN.md §5.2)
// ---------------------------------------------------------------------------

export interface ConversionResult {
  value: number;
  converted: boolean;
}

/** Convert an amount into a base currency using the latest stored/live rate. */
export async function convertTo(
  amount: number,
  currency: string,
  base: string
): Promise<ConversionResult> {
  if (currency === base) return { value: amount, converted: true };
  const rate = await getRate(currency, base);
  if (typeof rate !== "number" || !Number.isFinite(rate)) {
    return { value: amount, converted: false };
  }
  return { value: mul(amount, rate), converted: true };
}

/**
 * Aggregated dashboard totals over a time window, in a base currency.
 * Returns raw amounts plus a flag noting whether any account could not be
 * converted (missing FX rate), so the UI can surface "unconverted" clearly.
 */
export interface Totals {
  income: number;
  expense: number;
  net: number;
  balance: number;
  incomplete: boolean;
}

export interface TotalsOptions {
  baseCurrency: string;
  from?: string; // ISO date lower bound (inclusive)
  to?: string; // ISO date upper bound (inclusive)
}

export async function computeTotals(
  accounts: Account[],
  options: TotalsOptions
): Promise<Totals> {
  const [balances, transactions, parts] = await Promise.all([
    computeBalances(accounts),
    db.transactions.toArray(),
    db.splitParts.toArray(),
  ]);

  let income = new Decimal(0);
  let expense = new Decimal(0);
  let balance = new Decimal(0);
  let incomplete = false;

  const accountCurrency = (id: string | undefined) =>
    accounts.find((a) => a.id === id)?.currency ?? options.baseCurrency;

  const inWindow = (t: Transaction) => {
    if (t.deleted) return false;
    if (options.from && t.date < options.from) return false;
    if (options.to && t.date > options.to) return false;
    return true;
  };

  // Total balance: every account, converted into the base currency.
  for (const a of accounts) {
    if (a.archived) continue;
    const amt = balances.get(a.id) ?? a.initialBalance;
    const c = await convertTo(amt, a.currency, options.baseCurrency);
    balance = balance.plus(c.value);
    if (!c.converted) incomplete = true;
  }

  // Income / expense for the period.
  for (const t of transactions) {
    if (!inWindow(t) || t.isSplit) continue;
    if (t.kind === "income") {
      const c = await convertTo(
        t.amount ?? 0,
        accountCurrency(t.accountId),
        options.baseCurrency
      );
      income = income.plus(c.value);
      if (!c.converted) incomplete = true;
    } else if (t.kind === "expense") {
      const c = await convertTo(
        t.amount ?? 0,
        accountCurrency(t.accountId),
        options.baseCurrency
      );
      expense = expense.plus(c.value);
      if (!c.converted) incomplete = true;
    }
    // transfers & splits are neutral overall (they move, not earn/spend)
  }

  for (const p of parts) {
    if (p.deleted) continue;
    const parent = transactions.find((t) => t.id === p.parentId);
    if (parent && !inWindow(parent)) continue;
    const c = await convertTo(
      p.amount,
      accountCurrency(p.accountId),
      options.baseCurrency
    );
    if (p.kind === "income") income = income.plus(c.value);
    else expense = expense.plus(c.value);
    if (!c.converted) incomplete = true;
  }

  return {
    income: round2(income),
    expense: round2(expense),
    net: round2(income.minus(expense)),
    balance: round2(balance),
    incomplete,
  };
}

// ---------------------------------------------------------------------------
// Balance over time (PLAN.md §5.6)
// ---------------------------------------------------------------------------

export interface BalancePoint {
  date: string;
  balance: number;
}

/**
 * Cumulative balance series in the base currency, starting from the sum of
 * initial balances and walking forward over every dated cash flow.
 */
export async function computeBalanceSeries(
  accounts: Account[],
  baseCurrency: string
): Promise<BalancePoint[]> {
  const active = accounts.filter((a) => !a.archived && !a.deleted);
  const [transactions, parts] = await Promise.all([
    db.transactions.toArray(),
    db.splitParts.toArray(),
  ]);

  const currencyOf = (id: string | undefined) =>
    accounts.find((a) => a.id === id)?.currency ?? baseCurrency;

  let running = new Decimal(0);
  for (const a of active) {
    const c = await convertTo(a.initialBalance, a.currency, baseCurrency);
    running = running.plus(c.value);
  }

  interface Event {
    date: string;
    delta: number;
  }
  const events: Event[] = [];

  for (const t of transactions) {
    if (t.deleted || t.isSplit) continue;
    if (t.kind === "income") {
      const c = await convertTo(t.amount ?? 0, currencyOf(t.accountId), baseCurrency);
      events.push({ date: t.date, delta: c.value });
    } else if (t.kind === "expense") {
      const c = await convertTo(t.amount ?? 0, currencyOf(t.accountId), baseCurrency);
      events.push({ date: t.date, delta: -c.value });
    } else if (t.kind === "transfer") {
      const from = await convertTo(t.fromAmount ?? 0, currencyOf(t.fromAccountId), baseCurrency);
      const to = await convertTo(t.toAmount ?? 0, currencyOf(t.toAccountId), baseCurrency);
      const fee = await convertTo(t.fee ?? 0, currencyOf(t.fromAccountId), baseCurrency);
      events.push({ date: t.date, delta: to.value - from.value - fee.value });
    } else if (t.kind === "adjustment") {
      const c = await convertTo(t.amount ?? 0, currencyOf(t.accountId), baseCurrency);
      events.push({ date: t.date, delta: c.value });
    }
  }

  const byId = new Map(transactions.map((t) => [t.id, t]));
  for (const p of parts) {
    if (p.deleted) continue;
    const parent = byId.get(p.parentId);
    if (!parent || parent.deleted) continue;
    const c = await convertTo(p.amount, currencyOf(p.accountId), baseCurrency);
    events.push({ date: parent.date, delta: p.kind === "income" ? c.value : -c.value });
  }

  events.sort((a, b) => a.date.localeCompare(b.date));
  if (events.length === 0) {
    return [{ date: new Date().toISOString().slice(0, 10), balance: round2(running) }];
  }

  const points: BalancePoint[] = [{ date: events[0].date, balance: round2(running) }];
  for (const e of events) {
    running = running.plus(e.delta);
    points.push({ date: e.date, balance: round2(running) });
  }
  return points;
}

// ---------------------------------------------------------------------------
// Running balances (per-transaction account balance)
// ---------------------------------------------------------------------------

export interface RunningBalanceEntry {
  single?: { accountId: string; balance: number };
  from?: { accountId: string; balance: number };
  to?: { accountId: string; balance: number };
}

/**
 * Compute the running account balance immediately after each transaction, in
 * chronological order. Split parts are included in the running total (so later
 * balances stay correct) but produce no display entry — the UI skips splits.
 * Transfers yield both a source and destination balance.
 */
export async function computeRunningBalances(
  accounts: Account[]
): Promise<Map<string, RunningBalanceEntry>> {
  const [transactions, parts] = await Promise.all([
    db.transactions.toArray(),
    db.splitParts.toArray(),
  ]);

  const running = new Map<string, Decimal>();
  for (const a of accounts) running.set(a.id, money(a.initialBalance));

  interface Event {
    txId: string;
    accountId: string;
    delta: Decimal;
    sortKey: string;
    record: "single" | "from" | "to" | "none";
  }

  const events: Event[] = [];
  const push = (
    t: Transaction,
    accountId: string | undefined,
    delta: Decimal,
    record: Event["record"]
  ) => {
    if (!accountId || !running.has(accountId)) return;
    events.push({
      txId: t.id,
      accountId,
      delta,
      sortKey: `${t.date}|${t.createdAt}|${t.id}`,
      record,
    });
  };

  const byId = new Map(transactions.map((t) => [t.id, t]));

  for (const t of transactions) {
    if (t.deleted || t.isSplit) continue;
    switch (t.kind) {
      case "income":
        push(t, t.accountId, money(t.amount), "single");
        break;
      case "expense":
        push(t, t.accountId, money(t.amount).neg(), "single");
        break;
      case "adjustment":
        push(t, t.accountId, money(t.amount), "single");
        break;
      case "transfer":
        push(t, t.fromAccountId, money(t.fromAmount).plus(money(t.fee)).neg(), "from");
        push(t, t.toAccountId, money(t.toAmount), "to");
        break;
    }
  }

  for (const p of parts) {
    if (p.deleted) continue;
    const parent = byId.get(p.parentId);
    if (!parent || parent.deleted) continue;
    if (!p.accountId || !running.has(p.accountId)) continue;
    events.push({
      txId: parent.id,
      accountId: p.accountId,
      delta: p.kind === "income" ? money(p.amount) : money(p.amount).neg(),
      sortKey: `${parent.date}|${parent.createdAt}|${parent.id}|${p.id}`,
      record: "none",
    });
  }

  events.sort((a, b) => a.sortKey.localeCompare(b.sortKey));

  const display = new Map<string, RunningBalanceEntry>();
  for (const e of events) {
    const bal = running.get(e.accountId)!.plus(e.delta);
    running.set(e.accountId, bal);

    if (e.record === "none") continue;
    const rounded = round2(bal);
    const entry = display.get(e.txId) ?? {};
    if (e.record === "single") entry.single = { accountId: e.accountId, balance: rounded };
    else if (e.record === "from") entry.from = { accountId: e.accountId, balance: rounded };
    else entry.to = { accountId: e.accountId, balance: rounded };
    display.set(e.txId, entry);
  }

  return display;
}
