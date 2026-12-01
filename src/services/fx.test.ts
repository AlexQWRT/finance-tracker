import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/db";
import { fetchLiveRate, getRate, pairKey, saveManualRate } from "./fx";

describe("services/fx", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("pairKey joins currencies", () => {
    expect(pairKey("USD", "EUR")).toBe("USD_EUR");
  });

  it("getRate returns 1 for the same currency", async () => {
    expect(await getRate("USD", "USD")).toBe(1);
  });

  it("getRate returns undefined when no rate is stored", async () => {
    expect(await getRate("USD", "EUR")).toBeUndefined();
  });

  it("saveManualRate round-trips through getRate", async () => {
    await saveManualRate("USD", "EUR", 0.92);
    expect(await getRate("USD", "EUR")).toBe(0.92);
    const stored = await db.syncMeta.get("rate:USD_EUR");
    expect(stored?.value).toMatchObject({ pair: "USD_EUR", source: "manual" });
  });

  it("fetchLiveRate fetches, caches and returns a rate", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ rates: { EUR: 0.9 } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const rate = await fetchLiveRate("USD", "EUR");
    expect(rate).toBe(0.9);
    expect(await getRate("USD", "EUR")).toBe(0.9);
    const stored = await db.syncMeta.get("rate:USD_EUR");
    expect(stored?.value).toMatchObject({ source: "live" });
  });

  it("fetchLiveRate throws on a non-ok response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    await expect(fetchLiveRate("USD", "EUR")).rejects.toThrow(/404/);
  });

  it("fetchLiveRate throws when the pair is missing", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ rates: {} }),
    }));
    await expect(fetchLiveRate("USD", "EUR")).rejects.toThrow(/No rate/);
  });
});
