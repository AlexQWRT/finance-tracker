import { describe, expect, it } from "vitest";
import { createAccount } from "./accounts";
import {
  createAdjustment,
  createSplit,
  createTransaction,
  createTransfer,
  deleteTransaction,
} from "./transactions";
import {
  computeAccountBalance,
  computeBalances,
  computeBalanceSeries,
  computeRunningBalances,
  computeTotals,
} from "./balance";
import { saveManualRate } from "./fx";
import type { Account } from "@/types";

async function account(partial: Partial<Account> & { name: string; currency?: string; initialBalance?: number }): Promise<Account> {
  return createAccount({
    kind: "bank",
    archived: false,
    initialBalance: 0,
    currency: "USD",
    ...partial,
  });
}

describe("services/balance.computeBalances", () => {
  it("derives balance from initial + income − expense", async () => {
    const a = await account({ name: "A", initialBalance: 100 });
    await createTransaction({ kind: "income", accountId: a.id, amount: 50, date: "2024-01-01" });
    await createTransaction({ kind: "expense", accountId: a.id, amount: 30, date: "2024-01-02" });

    const balances = await computeBalances([a]);
    expect(balances.get(a.id)).toBe(120);
  });

  it("includes transfers, adjustments and split parts", async () => {
    const a = await account({ name: "A", initialBalance: 0 });
    const b = await account({ name: "B", initialBalance: 0 });

    await createTransaction({ kind: "income", accountId: a.id, amount: 100, date: "2024-01-01" });
    await createTransfer({ fromAccountId: a.id, toAccountId: b.id, fromAmount: 40, toAmount: 40, exchangeRate: 1, date: "2024-01-02" });
    await createAdjustment({ accountId: a.id, amount: 5, date: "2024-01-03" });
    await createSplit({
      kind: "expense",
      date: "2024-01-04",
      parts: [
        { accountId: a.id, amount: 10 },
        { accountId: a.id, amount: 20 },
      ],
    });

    const balances = await computeBalances([a, b]);
    // a: 100 - 40 + 5 - 10 - 20 = 35
    expect(balances.get(a.id)).toBe(35);
    // b: +40
    expect(balances.get(b.id)).toBe(40);
  });

  it("ignores soft-deleted transactions", async () => {
    const a = await account({ name: "A", initialBalance: 0 });
    await createTransaction({ kind: "income", accountId: a.id, amount: 100, date: "2024-01-01" });
    const del = await createTransaction({ kind: "expense", accountId: a.id, amount: 50, date: "2024-01-01" });
    await deleteTransaction(del.id);

    const balances = await computeBalances([a]);
    expect(balances.get(a.id)).toBe(100);
  });

  it("computes a single account balance", async () => {
    const a = await account({ name: "A", initialBalance: 10 });
    expect(await computeAccountBalance(a)).toBe(10);
  });

  it("subtracts the transfer fee from the source account", async () => {
    const a = await account({ name: "A", initialBalance: 4050 });
    const b = await account({ name: "B", initialBalance: 0 });

    await createTransfer({
      fromAccountId: a.id,
      toAccountId: b.id,
      fromAmount: 500,
      toAmount: 500,
      exchangeRate: 1,
      fee: 5,
      date: "2024-01-01",
    });

    const balances = await computeBalances([a, b]);
    // a: 4050 − 500 (transfer) − 5 (fee) = 3545
    expect(balances.get(a.id)).toBe(3545);
    // b: +500
    expect(balances.get(b.id)).toBe(500);
  });
});

describe("services/balance.computeTotals", () => {
  it("aggregates income/expense/net/balance within a window", async () => {
    const a = await account({ name: "A", initialBalance: 1000 });
    await createTransaction({ kind: "income", accountId: a.id, amount: 500, date: "2024-02-01" });
    await createTransaction({ kind: "income", accountId: a.id, amount: 50, date: "2024-01-01" });
    await createTransaction({ kind: "expense", accountId: a.id, amount: 200, date: "2024-02-10" });

    const totals = await computeTotals([a], {
      baseCurrency: "USD",
      from: "2024-02-01",
      to: "2024-02-28",
    });
    expect(totals.income).toBe(500);
    expect(totals.expense).toBe(200);
    expect(totals.net).toBe(300);
    // `balance` is the derived current balance (not windowed): 1000 + 500 + 50 − 200.
    expect(totals.balance).toBe(1350);
    expect(totals.incomplete).toBe(false);
  });

  it("flags incomplete when an FX rate is missing", async () => {
    const a = await account({ name: "A", currency: "EUR", initialBalance: 0 });
    await createTransaction({ kind: "income", accountId: a.id, amount: 100, date: "2024-01-01" });

    const totals = await computeTotals([a], { baseCurrency: "USD" });
    expect(totals.incomplete).toBe(true);
  });

  it("converts cross-currency using a stored rate", async () => {
    const a = await account({ name: "A", currency: "EUR", initialBalance: 0 });
    await saveManualRate("EUR", "USD", 1.1);
    await createTransaction({ kind: "income", accountId: a.id, amount: 100, date: "2024-01-01" });

    const totals = await computeTotals([a], { baseCurrency: "USD" });
    expect(totals.income).toBe(110);
    expect(totals.incomplete).toBe(false);
  });

  it("includes split parts as income/expense", async () => {
    const a = await account({ name: "A", initialBalance: 0 });
    await createSplit({
      kind: "income",
      date: "2024-01-01",
      parts: [
        { accountId: a.id, amount: 100 },
        { accountId: a.id, amount: 50 },
      ],
    });
    const totals = await computeTotals([a], { baseCurrency: "USD" });
    expect(totals.income).toBe(150);
    expect(totals.expense).toBe(0);
  });
});

describe("services/balance.computeBalanceSeries", () => {
  it("walks cumulative balance forward over time", async () => {
    const a = await account({ name: "A", initialBalance: 100 });
    await createTransaction({ kind: "income", accountId: a.id, amount: 50, date: "2024-01-05" });
    await createTransaction({ kind: "expense", accountId: a.id, amount: 20, date: "2024-01-10" });

    const series = await computeBalanceSeries([a], "USD");
    expect(series[0].balance).toBe(100);
    expect(series[1].balance).toBe(150);
    expect(series[2].balance).toBe(130);
  });

  it("returns a single starting point when there are no transactions", async () => {
    const a = await account({ name: "A", initialBalance: 42 });
    const series = await computeBalanceSeries([a], "USD");
    expect(series).toHaveLength(1);
    expect(series[0].balance).toBe(42);
  });
});

describe("services/balance.computeRunningBalances", () => {
  it("produces running balance after each transaction", async () => {
    const a = await account({ name: "A", initialBalance: 100 });
    const t1 = await createTransaction({ kind: "income", accountId: a.id, amount: 50, date: "2024-01-01" });
    const t2 = await createTransaction({ kind: "expense", accountId: a.id, amount: 30, date: "2024-01-02" });

    const map = await computeRunningBalances([a]);
    expect(map.get(t1.id)?.single?.balance).toBe(150);
    expect(map.get(t2.id)?.single?.balance).toBe(120);
  });

  it("transfer yields both source and destination running balances", async () => {
    const a = await account({ name: "A", initialBalance: 100 });
    const b = await account({ name: "B", initialBalance: 0 });
    const t = await createTransfer({ fromAccountId: a.id, toAccountId: b.id, fromAmount: 40, toAmount: 40, exchangeRate: 1, date: "2024-01-01" });

    const map = await computeRunningBalances([a, b]);
    const entry = map.get(t.id);
    expect(entry?.from?.balance).toBe(60);
    expect(entry?.to?.balance).toBe(40);
  });

  it("subtracts the transfer fee from the source running balance", async () => {
    const a = await account({ name: "A", initialBalance: 4050 });
    const b = await account({ name: "B", initialBalance: 0 });
    const t = await createTransfer({ fromAccountId: a.id, toAccountId: b.id, fromAmount: 500, toAmount: 500, exchangeRate: 1, fee: 5, date: "2024-01-01" });

    const map = await computeRunningBalances([a, b]);
    const entry = map.get(t.id);
    expect(entry?.from?.balance).toBe(3545);
    expect(entry?.to?.balance).toBe(500);
  });
});
