import { db } from "@/db/db";
import type { Account } from "@/types";
import { nowISO } from "@/lib/dates";

export type AccountInput = Omit<Account, "id" | "createdAt" | "updatedAt">;

export function listAccounts(): Promise<Account[]> {
  return db.accounts.orderBy("name").toArray();
}

export function getAccount(id: string): Promise<Account | undefined> {
  return db.accounts.get(id);
}

export async function createAccount(input: AccountInput): Promise<Account> {
  const ts = nowISO();
  const account: Account = {
    ...input,
    id: crypto.randomUUID(),
    createdAt: ts,
    updatedAt: ts,
  };
  await db.accounts.add(account);
  return account;
}

export async function updateAccount(
  id: string,
  patch: Partial<AccountInput>
): Promise<void> {
  await db.accounts.update(id, { ...patch, updatedAt: nowISO() });
}

/** Archive (soft-hide) instead of delete — balances must stay consistent. */
export async function archiveAccount(id: string): Promise<void> {
  await db.accounts.update(id, { archived: true, updatedAt: nowISO() });
}

/** Restore a previously archived account. */
export async function unarchiveAccount(id: string): Promise<void> {
  await db.accounts.update(id, { archived: false, updatedAt: nowISO() });
}

/** Soft delete — sets the sync tombstone. */
export async function deleteAccount(id: string): Promise<void> {
  await db.accounts.update(id, { deleted: true, updatedAt: nowISO() });
}
