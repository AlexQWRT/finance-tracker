import { afterEach, beforeEach } from "vitest";
import { cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
// Provide a working IndexedDB (Dexie) in the Node/jsdom test environment.
import "fake-indexeddb/auto";
import "@/i18n";
import { db } from "@/db/db";

// jsdom does not guarantee WebCrypto; Node exposes `crypto.randomUUID` via its
// own webcrypto but guard against environments that lack it.
if (typeof globalThis.crypto === "undefined" || !globalThis.crypto.randomUUID) {
  Object.defineProperty(globalThis, "crypto", {
    value: { randomUUID: () => `00000000-0000-4000-8000-${String(Date.now()).slice(-12)}` },
    configurable: true,
  });
}

// Recharts' <ResponsiveContainer> needs ResizeObserver, which jsdom does not
// provide. Stub it so page smoke tests can render charts.
if (typeof globalThis.ResizeObserver === "undefined") {
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = ResizeObserverStub;
}

// App theme logic reads matchMedia when the theme is "system".
if (typeof window !== "undefined" && !window.matchMedia) {
  Object.defineProperty(window, "matchMedia", {
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

beforeEach(async () => {
  // Start every test from an empty database.
  await db.delete();
  await db.open();
});

afterEach(() => {
  cleanup();
});
