import { useUIStore } from "@/state/ui";
import { useAccounts } from "./useAccounts";

/**
 * Resolve the base currency for aggregated summaries. A user-set preference
 * wins; otherwise it falls back to the first account's currency (or USD).
 */
export function useBaseCurrency(): string {
  const baseCurrency = useUIStore((s) => s.baseCurrency);
  const { allAccounts } = useAccounts(true);
  if (baseCurrency) return baseCurrency;
  return allAccounts[0]?.currency ?? "USD";
}
