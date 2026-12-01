import { describe, expect, it } from "vitest";
import { add, div, money, mul, round2, sub, sum } from "./money";

describe("lib/money (decimal.js money math)", () => {
  it("rounds to two decimals with half-up", () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(1.004)).toBe(1.0);
    expect(round2(0.1 + 0.2)).toBe(0.3);
    expect(round2(null)).toBe(0);
    expect(round2(undefined)).toBe(0);
  });

  it("add/sub/mul/div avoid floating point drift", () => {
    expect(add(0.1, 0.2)).toBe(0.3);
    expect(sub(0.3, 0.1)).toBe(0.2);
    expect(mul(0.1, 0.2)).toBe(0.02);
    expect(div(0.3, 3)).toBe(0.1);
  });

  it("sum() accumulates a list precisely", () => {
    expect(sum([0.1, 0.2, 0.3])).toBe(0.6);
    expect(sum([1, 2.5, -0.5])).toBe(3);
    expect(sum([])).toBe(0);
    expect(sum([null, undefined, 5])).toBe(5);
  });

  it("money() coerces nullish to zero and builds a Decimal", () => {
    expect(money(null).toNumber()).toBe(0);
    expect(money(undefined).toNumber()).toBe(0);
    expect(money("12.34").toNumber()).toBe(12.34);
  });
});
