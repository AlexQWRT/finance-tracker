import { create } from "zustand";
import type { TxKind } from "@/types";

// Transaction list filters live here so they survive navigation between the
// list page and the dedicated filters page (see PLAN §5.4 / "Filters" button).
export interface TransactionFilters {
  search: string;
  kind: "all" | TxKind;
  accountId: string; // "" = all
  categoryId: string;
  from: string;
  to: string;
}

interface FiltersState extends TransactionFilters {
  set: (patch: Partial<TransactionFilters>) => void;
  reset: () => void;
}

const DEFAULTS: TransactionFilters = {
  search: "",
  kind: "all",
  accountId: "",
  categoryId: "",
  from: "",
  to: "",
};

export const useFiltersStore = create<FiltersState>()((set) => ({
  ...DEFAULTS,
  set: (patch) => set(patch),
  reset: () => set(DEFAULTS),
}));

/** Count how many non-empty filters are active (for the "Filters" badge). */
export function activeFilterCount(f: TransactionFilters): number {
  let n = 0;
  if (f.search.trim()) n++;
  if (f.kind !== "all") n++;
  if (f.accountId) n++;
  if (f.categoryId) n++;
  if (f.from) n++;
  if (f.to) n++;
  return n;
}
