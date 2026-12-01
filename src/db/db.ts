import Dexie, { type Table } from "dexie";
import type {
  Account,
  Category,
  RecurringTransaction,
  SplitPart,
  Subtype,
  SyncMeta,
  Transaction,
} from "@/types";

class FinanceDB extends Dexie {
  accounts!: Table<Account, string>;
  categories!: Table<Category, string>;
  subtypes!: Table<Subtype, string>;
  transactions!: Table<Transaction, string>;
  splitParts!: Table<SplitPart, string>;
  syncMeta!: Table<SyncMeta, string>;
  recurring!: Table<RecurringTransaction, string>;

  constructor() {
    super("finance-tracker");
    this.version(1).stores({
      accounts: "id, name, currency, archived, updatedAt",
      categories: "id, name, kind, sortOrder, archived, updatedAt",
      subtypes: "id, categoryId, name, sortOrder, updatedAt",
      transactions: "id, kind, accountId, parentId, date, updatedAt",
      splitParts: "id, parentId, accountId, categoryId, updatedAt",
      syncMeta: "key",
    });
    // v2: adds the recurring transactions table.
    this.version(2).stores({
      accounts: "id, name, currency, archived, updatedAt",
      categories: "id, name, kind, sortOrder, archived, updatedAt",
      subtypes: "id, categoryId, name, sortOrder, updatedAt",
      transactions: "id, kind, accountId, parentId, date, updatedAt",
      splitParts: "id, parentId, accountId, categoryId, updatedAt",
      syncMeta: "key",
      recurring: "id, active, startDate, updatedAt",
    });
  }
}

export const db = new FinanceDB();
