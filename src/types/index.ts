// Entity interfaces — the single source of truth for the Dexie schema.
// Every record carries an ISO `updatedAt` (client clock, UTC) used for
// last-write-wins sync. Soft-deletes use the `deleted` tombstone flag.

export type TxKind = "income" | "expense" | "transfer" | "adjustment";

export type AccountKind = "cash" | "bank" | "card" | "investment" | "other";
export type CategoryKind = "income" | "expense";
export type RecurrenceFrequency = "daily" | "weekly" | "monthly" | "yearly";

export interface Account {
  id: string;
  name: string;
  currency: string; // ISO 4217, e.g. "USD"
  kind: AccountKind;
  initialBalance: number; // starting balance in account currency
  color?: string;
  icon?: string;
  archived: boolean;
  createdAt: string; // ISO
  updatedAt: string; // ISO — used for last-write-wins
  deleted?: boolean; // sync tombstone
}

export interface Category {
  id: string;
  name: string;
  kind: CategoryKind;
  color?: string;
  icon?: string;
  sortOrder: number;
  archived: boolean;
  system?: boolean; // non-deletable default category (e.g. "Other")
  createdAt: string;
  updatedAt: string;
  deleted?: boolean;
}

export interface Subtype {
  id: string;
  categoryId: string;
  name: string;
  color?: string;
  sortOrder: number;
  system?: boolean; // non-deletable default subtype (e.g. "Other")
  createdAt: string;
  updatedAt: string;
  deleted?: boolean;
}

export interface Transaction {
  id: string;
  kind: TxKind;
  name?: string; // optional user-facing name/description
  accountId?: string; // income/expense/adjustment: the account
  categoryId?: string;
  subtypeId?: string;
  amount?: number; // income/expense/adjustment amount (account currency)
  // transfer fields:
  fromAccountId?: string;
  toAccountId?: string;
  fromAmount?: number; // in from-account currency
  toAmount?: number; // in to-account currency
  exchangeRate?: number; // fromAmount / toAmount (or user-entered)
  fee?: number;
  // split fields (a split is an income/expense with multiple parts):
  isSplit?: boolean;
  splitTotal?: number; // convenience: sum of parts in a base currency
  // common:
  currency?: string; // display/base currency for the record
  date: string; // ISO date
  note?: string;
  tags?: string[];
  recurringId?: string; // set when auto-generated from a recurring transaction
  createdAt: string;
  updatedAt: string;
  deleted?: boolean;
}

export interface SplitPart {
  id: string;
  parentId: string; // references a split Transaction (income/expense with isSplit)
  accountId: string; // may differ per part
  categoryId?: string;
  subtypeId?: string;
  amount: number; // in the part's account currency
  kind: "income" | "expense";
  note?: string;
  createdAt: string;
  updatedAt: string;
  deleted?: boolean;
}

export interface SyncMeta {
  key: string; // e.g. "driveFolderId", "lastSyncAt", "baseCurrency"
  value: unknown;
  updatedAt: string;
}

export interface RecurringPart {
  accountId: string;
  categoryId?: string;
  subtypeId?: string;
  amount: number;
  kind: "income" | "expense";
}

export interface RecurringTransaction {
  id: string;
  kind: "income" | "expense" | "transfer";
  name?: string;
  // income/expense fields:
  accountId?: string;
  categoryId?: string;
  subtypeId?: string;
  amount?: number;
  // transfer fields:
  fromAccountId?: string;
  toAccountId?: string;
  fromAmount?: number;
  toAmount?: number;
  exchangeRate?: number;
  fee?: number;
  currency?: string;
  // split fields (present when the recurring transaction is a split income/expense):
  parts?: RecurringPart[];
  // recurrence:
  frequency: RecurrenceFrequency;
  interval: number; // every N (days/weeks/months/years)
  startDate: string; // ISO date of first occurrence
  endDate?: string; // optional end (inclusive)
  note?: string;
  tags?: string[];
  active: boolean;
  lastGeneratedAt?: string; // ISO date up to which instances were generated
  createdAt: string;
  updatedAt: string;
  deleted?: boolean;
}
