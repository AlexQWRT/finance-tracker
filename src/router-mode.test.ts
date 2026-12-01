import { describe, expect, it } from "vitest";
import { shouldUseHashRouter } from "./router-mode";

describe("shouldUseHashRouter", () => {
  it("uses hash routing for the standalone single-file build", () => {
    // VITE_SINGLE_FILE is "true" in the single-file build regardless of how it
    // is served (file:// or a static server without an SPA fallback).
    expect(shouldUseHashRouter("true", "file:")).toBe(true);
    expect(shouldUseHashRouter("true", "http:")).toBe(true);
    expect(shouldUseHashRouter("true", "")).toBe(true);
  });

  it("uses hash routing when served from disk (file://)", () => {
    // A browser-router build opened directly from disk would break on any
    // navigation, so we fall back to hash routing purely on protocol.
    expect(shouldUseHashRouter(undefined, "file:")).toBe(true);
    expect(shouldUseHashRouter("", "file:")).toBe(true);
  });

  it("uses path-based routing for the hosted PWA build over http(s)", () => {
    expect(shouldUseHashRouter(undefined, "http:")).toBe(false);
    expect(shouldUseHashRouter(undefined, "https:")).toBe(false);
    expect(shouldUseHashRouter("", "http:")).toBe(false);
  });
});
