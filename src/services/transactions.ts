import { db } from "@/db/db";
import type { SplitPart, Transaction } from "@/types";
import { nowISO } from "@/lib/dates";
import { sum } from "@/lib/money";

export type TransactionInput = Omit<Transaction, "id" | "createdAt" | "updatedAt">;

export function listTransactions(): Promise<Transaction[]> {
  return db.transactions.orderBy("date").reverse().toArray();
}

export function getTransaction(id: string): Promise<Transaction | undefined> {
  return db.transactions.get(id);
}

export function listSplitParts(parentId: string): Promise<SplitPart[]> {
  return db.splitParts.where("parentId").equals(parentId).toArray();
}

export async function createTransaction(
  input: TransactionInput
): Promise<Transaction> {
  const ts = nowISO();
  const tx: Transaction = {
    ...input,
    id: crypto.randomUUID(),
    createdAt: ts,
    updatedAt: ts,
  };
  await db.transactions.add(tx);
  return tx;
}

export async function updateTransaction(
  id: string,
  patch: Partial<TransactionInput>
): Promise<void> {
  await db.transactions.update(id, { ...patch, updatedAt: nowISO() });
}

/** Soft delete — sets the sync tombstone, cascading to split parts. */
export async function deleteTransaction(id: string): Promise<void> {
  const tx = await db.transactions.get(id);
  const ts = nowISO();
  await db.transaction("rw", db.transactions, db.splitParts, async () => {
    await db.transactions.update(id, { deleted: true, updatedAt: ts });
    if (tx?.isSplit) {
      const parts = await db.splitParts.where("parentId").equals(id).toArray();
      if (parts.length) {
        await db.splitParts.bulkPut(
          parts.map((p) => ({ ...p, deleted: true, updatedAt: ts }))
        );
      }
    }
  });
}

// ---------------------------------------------------------------------------
// Transfers (PLAN.md §5.4–5.5)
// ---------------------------------------------------------------------------

export interface TransferInput {
  fromAccountId: string;
  toAccountId: string;
  fromAmount: number;
  toAmount: number;
  exchangeRate: number; // fromAmount / toAmount
  fee?: number;
  currency?: string; // base/display currency for the record
  name?: string;
  date: string;
  note?: string;
  recurringId?: string;
}

export async function createTransfer(input: TransferInput): Promise<Transaction> {
  const ts = nowISO();
  const tx: Transaction = {
    id: crypto.randomUUID(),
    kind: "transfer",
    name: input.name,
    fromAccountId: input.fromAccountId,
    toAccountId: input.toAccountId,
    fromAmount: input.fromAmount,
    toAmount: input.toAmount,
    exchangeRate: input.exchangeRate,
    fee: input.fee,
    currency: input.currency,
    date: input.date,
    note: input.note,
    recurringId: input.recurringId,
    createdAt: ts,
    updatedAt: ts,
  };
  await db.transactions.add(tx);
  return tx;
}

// ---------------------------------------------------------------------------
// Balance adjustments (PLAN §5.2 — reconciliation corrections)
// ---------------------------------------------------------------------------

export interface AdjustmentInput {
  accountId: string;
  amount: number; // signed delta in the account currency
  currency?: string;
  name?: string;
  date: string;
  note?: string;
}

/** Create a balance-correction transaction (a signed delta on one account). */
export async function createAdjustment(
  input: AdjustmentInput
): Promise<Transaction> {
  return createTransaction({
    kind: "adjustment",
    accountId: input.accountId,
    amount: input.amount,
    currency: input.currency,
    name: input.name,
    date: input.date,
    note: input.note,
  });
}

// ---------------------------------------------------------------------------
// Split transactions (PLAN.md §5.5–5.6)
// ---------------------------------------------------------------------------

export interface SplitPartInput {
  accountId: string;
  categoryId?: string;
  subtypeId?: string;
  amount: number; // in the part's account currency
  note?: string;
}

export interface SplitInput {
  kind: "income" | "expense"; // direction of the whole split
  date: string;
  note?: string;
  name?: string;
  currency?: string; // display/base currency for the parent record
  parts: SplitPartInput[];
}

export async function createSplit(input: SplitInput): Promise<Transaction> {
  if (input.parts.length < 2) {
    throw new Error("A split transaction needs at least two parts");
  }
  const ts = nowISO();
  const parentId = crypto.randomUUID();

  const parent: Transaction = {
    id: parentId,
    kind: input.kind,
    isSplit: true,
    name: input.name,
    splitTotal: sum(input.parts.map((p) => p.amount)),
    currency: input.currency,
    date: input.date,
    note: input.note,
    createdAt: ts,
    updatedAt: ts,
  };

  const parts: SplitPart[] = input.parts.map((p) => ({
    ...p,
    id: crypto.randomUUID(),
    parentId,
    kind: input.kind,
    createdAt: ts,
    updatedAt: ts,
  }));

  await db.transaction("rw", db.transactions, db.splitParts, async () => {
    await db.transactions.add(parent);
    await db.splitParts.bulkAdd(parts);
  });

  return parent;
}

/**
 * Replace a split's parts in place. Keeps the parent record and swaps out its
 * parts atomically (soft-delete removed parts so sync keeps tombstones).
 */
export async function updateSplit(
  parentId: string,
  input: SplitInput
): Promise<void> {
  const ts = nowISO();
  await db.transaction("rw", db.transactions, db.splitParts, async () => {
    await db.transactions.update(parentId, {
      kind: input.kind,
      name: input.name,
      splitTotal: sum(input.parts.map((p) => p.amount)),
      currency: input.currency,
      date: input.date,
      note: input.note,
      updatedAt: ts,
    });

    const existing = await db.splitParts
      .where("parentId")
      .equals(parentId)
      .toArray();

    // Tombstone any removed parts, upsert the rest by stable position/id.
    const incoming = input.parts.map((p, i) => {
      const prior = existing[i];
      return {
        ...p,
        id: prior?.id ?? crypto.randomUUID(),
        parentId,
        kind: input.kind,
        createdAt: prior?.createdAt ?? ts,
        updatedAt: ts,
      } satisfies SplitPart;
    });

    const removed = existing.slice(incoming.length).map((p) => ({
      ...p,
      deleted: true,
      updatedAt: ts,
    }));

    await db.splitParts.bulkPut([...incoming, ...removed]);
  });
}
