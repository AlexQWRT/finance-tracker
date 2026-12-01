import { useLiveQuery } from "./useLiveQuery";
import { db } from "@/db/db";
import { computeBalances } from "@/services/balance";
import type { Account } from "@/types";

/**
 * Live accounts plus their derived balances. `computeBalances` reads the
 * transactions and splitParts tables, so Dexie's liveQuery re-runs whenever
 * any of those change (not just when accounts change).
 */
export function useAccounts(includeArchived = false) {
  const accounts = useLiveQuery(() => db.accounts.orderBy("name").toArray(), []);
  const balances = useLiveQuery(
    () => computeBalances(accounts ?? []),
    [accounts]
  );

  const allAccounts = accounts ?? [];
  const visible = allAccounts.filter(
    (a) => !a.deleted && (includeArchived || !a.archived)
  );
  const balanceMap = balances ?? new Map<string, number>();

  return {
    accounts: visible,
    allAccounts,
    balances: balanceMap,
    balanceOf: (id: string) => balanceMap.get(id) ?? 0,
    byId: (id: string | undefined) =>
      allAccounts.find((a) => a.id === id) as Account | undefined,
  };
}
