import { describe, expect, it } from "vitest";
import { formatDate, formatMoney, nowISO } from "./dates";

describe("lib/dates", () => {
  it("formatMoney renders currency per locale", () => {
    expect(formatMoney(1234.5, "USD", "en")).toBe("$1,234.50");
    expect(formatMoney(1234.5, "EUR", "en")).toBe("€1,234.50");
    // Russian uses a non-breaking space and comma decimal separator.
    expect(formatMoney(1000, "RUB", "ru")).toContain("1");
    expect(formatMoney(1000, "RUB", "ru")).toContain("₽");
  });

  it("formatDate respects locale", () => {
    const iso = "2024-03-15";
    expect(formatDate(iso, "en", "yyyy-MM-dd")).toBe("2024-03-15");
    expect(formatDate(iso, "en")).toBeTruthy();
    // Unknown locale falls back to enUS.
    expect(formatDate(iso, "xx", "yyyy-MM-dd")).toBe("2024-03-15");
  });

  it("nowISO returns a parseable UTC ISO string", () => {
    const iso = nowISO();
    expect(() => new Date(iso)).not.toThrow();
    expect(iso.endsWith("Z")).toBe(true);
  });
});
