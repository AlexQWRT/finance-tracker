import { addDays, addMonths, addWeeks, addYears, format, parseISO } from "date-fns";
import { db } from "@/db/db";
import type { RecurringTransaction, SplitPart, Transaction } from "@/types";
import { nowISO } from "@/lib/dates";
import { sum } from "@/lib/money";

export type RecurringInput = Omit<
  RecurringTransaction,
  "id" | "createdAt" | "updatedAt" | "lastGeneratedAt" | "deleted"
>;

const iso = (d: Date) => format(d, "yyyy-MM-dd");

export function listRecurring(): Promise<RecurringTransaction[]> {
  return db.recurring.orderBy("startDate").toArray();
}

export function getRecurring(id: string): Promise<RecurringTransaction | undefined> {
  return db.recurring.get(id);
}

export async function createRecurring(
  input: RecurringInput
): Promise<RecurringTransaction> {
  const ts = nowISO();
  const r: RecurringTransaction = {
    ...input,
    id: crypto.randomUUID(),
    createdAt: ts,
    updatedAt: ts,
  };
  await db.recurring.add(r);
  return r;
}

export async function updateRecurring(
  id: string,
  patch: Partial<RecurringInput>
): Promise<void> {
  await db.recurring.update(id, { ...patch, updatedAt: nowISO() });
}

export async function deleteRecurring(id: string): Promise<void> {
  await db.recurring.update(id, { deleted: true, updatedAt: nowISO() });
}

export async function setRecurringActive(id: string, active: boolean): Promise<void> {
  await db.recurring.update(id, { active, updatedAt: nowISO() });
}

// ---------------------------------------------------------------------------
// Occurrence generation (PLAN §5.9)
// ---------------------------------------------------------------------------

function addByFrequency(
  start: Date,
  k: number,
  frequency: RecurringTransaction["frequency"],
  interval: number
): Date {
  switch (frequency) {
    case "daily":
      return addDays(start, k * interval);
    case "weekly":
      return addWeeks(start, k * interval);
    case "monthly":
      return addMonths(start, k * interval);
    case "yearly":
      return addYears(start, k * interval);
  }
}

/** Compute the ISO dates of occurrences strictly after `from` up to `to`. */
function occurrences(
  r: RecurringTransaction,
  from: string,
  to: string
): string[] {
  const start = parseISO(r.startDate);
  const out: string[] = [];
  for (let k = 0; k <= 5000; k++) {
    const d = addByFrequency(start, k, r.frequency, r.interval);
    const s = iso(d);
    if (s > to) break;
    if (r.endDate && s > r.endDate) break;
    if (s > from) out.push(s);
  }
  return out;
}

/** Materialize a single occurrence as a real transaction. */
async function materialize(r: RecurringTransaction, date: string): Promise<void> {
  const ts = nowISO();
  const common = {
    name: r.name,
    date,
    note: r.note,
    tags: r.tags,
    recurringId: r.id,
    createdAt: ts,
    updatedAt: ts,
  };

  if (r.kind === "transfer") {
    const tx: Transaction = {
      ...common,
      id: crypto.randomUUID(),
      kind: "transfer",
      fromAccountId: r.fromAccountId,
      toAccountId: r.toAccountId,
      fromAmount: r.fromAmount,
      toAmount: r.toAmount,
      exchangeRate: r.exchangeRate,
      fee: r.fee,
      currency: r.currency,
    };
    await db.transactions.add(tx);
    return;
  }

  if (r.parts?.length) {
    // A split income/expense: parent + parts.
    const parentId = crypto.randomUUID();
    const parent: Transaction = {
      ...common,
      id: parentId,
      kind: r.kind,
      isSplit: true,
      splitTotal: sum(r.parts.map((p) => p.amount)),
      currency: r.currency,
    };
    const parts: SplitPart[] = r.parts.map((p) => ({
      ...p,
      id: crypto.randomUUID(),
      parentId,
      kind: r.kind as "income" | "expense",
      createdAt: ts,
      updatedAt: ts,
    }));
    await db.transactions.add(parent);
    await db.splitParts.bulkAdd(parts);
    return;
  }

  const tx: Transaction = {
    ...common,
    id: crypto.randomUUID(),
    kind: r.kind,
    accountId: r.accountId,
    categoryId: r.categoryId,
    subtypeId: r.subtypeId,
    amount: r.amount,
    currency: r.currency,
  };
  await db.transactions.add(tx);
}

/**
 * Auto-generate due/overdue occurrences for all active recurring transactions
 * up to today. Idempotent: tracks `lastGeneratedAt` so nothing is duplicated.
 * Returns the number of transactions created. Runs once on app startup.
 */
export async function generateRecurring(): Promise<number> {
  const today = iso(new Date());
  const list = await db.recurring.toArray();
  let created = 0;

  for (const r of list) {
    if (r.deleted || !r.active) continue;
    const from = r.lastGeneratedAt ?? iso(addDays(parseISO(r.startDate), -1));
    const dates = occurrences(r, from, today);
    if (dates.length === 0) continue;

    await db.transaction("rw", db.transactions, db.splitParts, db.recurring, async () => {
      for (const d of dates) {
        await materialize(r, d);
        created++;
      }
      await db.recurring.update(r.id, {
        lastGeneratedAt: today,
        updatedAt: nowISO(),
      });
    });
  }

  return created;
}
