import { beforeEach, describe, expect, it } from "vitest";
import { activeFilterCount, useFiltersStore, type TransactionFilters } from "./filters";

describe("state/filters", () => {
  beforeEach(() => {
    useFiltersStore.getState().reset();
  });

  it("starts with all defaults", () => {
    const s = useFiltersStore.getState();
    expect(s.search).toBe("");
    expect(s.kind).toBe("all");
    expect(s.accountId).toBe("");
    expect(s.categoryId).toBe("");
    expect(s.from).toBe("");
    expect(s.to).toBe("");
    expect(activeFilterCount(s)).toBe(0);
  });

  it("set() patches partial state and reset() clears it", () => {
    useFiltersStore.getState().set({ kind: "expense", search: "  coffee  " });
    let s = useFiltersStore.getState();
    expect(s.kind).toBe("expense");
    expect(s.search).toBe("  coffee  ");
    expect(activeFilterCount(s)).toBe(2);

    useFiltersStore.getState().reset();
    s = useFiltersStore.getState();
    expect(s.kind).toBe("all");
    expect(activeFilterCount(s)).toBe(0);
  });

  it("activeFilterCount ignores blank search", () => {
    const base: TransactionFilters = {
      search: "   ",
      kind: "all",
      accountId: "",
      categoryId: "",
      from: "",
      to: "",
    };
    expect(activeFilterCount(base)).toBe(0);
    expect(activeFilterCount({ ...base, search: "x" })).toBe(1);
    expect(activeFilterCount({ ...base, kind: "transfer" })).toBe(1);
    expect(activeFilterCount({ ...base, accountId: "a" })).toBe(1);
    expect(activeFilterCount({ ...base, categoryId: "c" })).toBe(1);
    expect(activeFilterCount({ ...base, from: "2024-01-01" })).toBe(1);
    expect(activeFilterCount({ ...base, to: "2024-02-01" })).toBe(1);

    const all: TransactionFilters = {
      search: "x",
      kind: "income",
      accountId: "a",
      categoryId: "c",
      from: "2024-01-01",
      to: "2024-02-01",
    };
    expect(activeFilterCount(all)).toBe(6);
  });
});
