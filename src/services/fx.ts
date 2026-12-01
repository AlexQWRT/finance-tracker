import { db } from "@/db/db";

const FX_API = (import.meta.env.VITE_FX_API as string | undefined) ?? "https://api.frankfurter.app";

export interface Rate {
  pair: string; // e.g. "USD_EUR"
  rate: number;
  source: "manual" | "live";
  updatedAt: string;
}

/**
 * Foreign-exchange rates (PLAN.md §5.11). Manual rates are always available
 * offline; live rates are an optional online enhancement cached per pair.
 */

export function pairKey(from: string, to: string): string {
  return `${from}_${to}`;
}

export async function getRate(from: string, to: string): Promise<number | undefined> {
  if (from === to) return 1;
  const stored = await db.syncMeta.get(`rate:${pairKey(from, to)}`);
  const value = stored?.value as Rate | undefined;
  return value?.rate;
}

export async function saveManualRate(from: string, to: string, rate: number): Promise<void> {
  await db.syncMeta.put({
    key: `rate:${pairKey(from, to)}`,
    value: { pair: pairKey(from, to), rate, source: "manual", updatedAt: new Date().toISOString() } satisfies Rate,
    updatedAt: new Date().toISOString(),
  });
}

/** Fetch a live rate (no key). Fails gracefully when offline. */
export async function fetchLiveRate(from: string, to: string): Promise<number> {
  const url = `${FX_API}/latest?amount=1&from=${from}&to=${to}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`FX request failed: ${res.status}`);
  const data = (await res.json()) as { rates?: Record<string, number> };
  const rate = data.rates?.[to];
  if (typeof rate !== "number") throw new Error(`No rate for ${from} → ${to}`);
  await db.syncMeta.put({
    key: `rate:${pairKey(from, to)}`,
    value: { pair: pairKey(from, to), rate, source: "live", updatedAt: new Date().toISOString() } satisfies Rate,
    updatedAt: new Date().toISOString(),
  });
  return rate;
}
