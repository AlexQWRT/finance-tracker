import Decimal from "decimal.js";

// Precise money arithmetic. Amounts are stored as numbers in the database, but
// every addition/subtraction/multiplication that could drift from binary
// floating-point error is routed through Decimal.js here.

export function money(value: Decimal.Value | null | undefined): Decimal {
  return new Decimal(value ?? 0);
}

/** Round to 2 decimal places (half-up), returning a plain number. */
export function round2(value: Decimal.Value | null | undefined): number {
  return new Decimal(value ?? 0).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
}

export function add(a: Decimal.Value, b: Decimal.Value): number {
  return new Decimal(a).plus(b).toNumber();
}

export function sub(a: Decimal.Value, b: Decimal.Value): number {
  return new Decimal(a).minus(b).toNumber();
}

export function mul(a: Decimal.Value, b: Decimal.Value): number {
  return new Decimal(a).times(b).toNumber();
}

/** Sum a list of amounts precisely (returns a plain number). */
export function sum(values: Array<Decimal.Value | null | undefined>): number {
  let acc = new Decimal(0);
  for (const v of values) acc = acc.plus(new Decimal(v ?? 0));
  return acc.toNumber();
}

export function div(a: Decimal.Value, b: Decimal.Value): number {
  return new Decimal(a).div(b).toNumber();
}
