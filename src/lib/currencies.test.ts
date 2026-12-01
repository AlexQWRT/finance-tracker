import { describe, expect, it } from "vitest";
import { CURRENCIES, currencySymbol, findCurrency } from "./currencies";

describe("lib/currencies", () => {
  it("contains common currencies", () => {
    const codes = CURRENCIES.map((c) => c.code);
    expect(codes).toContain("USD");
    expect(codes).toContain("EUR");
    expect(codes).toContain("RUB");
    expect(codes).toContain("JPY");
  });

  it("has no duplicate currency codes", () => {
    const codes = CURRENCIES.map((c) => c.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("every entry has a code, symbol and name", () => {
    for (const c of CURRENCIES) {
      expect(c.code).toMatch(/^[A-Z]{3}$/);
      expect(c.symbol.length).toBeGreaterThan(0);
      expect(c.name.length).toBeGreaterThan(0);
    }
  });

  it("findCurrency resolves known and unknown codes", () => {
    expect(findCurrency("USD")?.name).toBe("US Dollar");
    expect(findCurrency("XXX")).toBeUndefined();
  });

  it("currencySymbol falls back to the code for unknown currencies", () => {
    expect(currencySymbol("USD")).toBe("$");
    expect(currencySymbol("XYZ")).toBe("XYZ");
  });
});
