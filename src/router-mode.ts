/**
 * Decides whether the app should use hash-based routing (`createHashRouter`)
 * instead of path-based routing (`createBrowserRouter`).
 *
 * Path-based routing relies on `history.pushState` mutating the URL path, which
 * breaks when the standalone single-file build is opened straight from disk
 * (`file://`) or served without an SPA history fallback. Hash routing keeps all
 * navigation inside the URL fragment (`#/dashboard`) and works everywhere.
 *
 * @param singleFileEnv value of `import.meta.env.VITE_SINGLE_FILE` (set to
 *   `"true"` in the single-file build; `undefined` elsewhere).
 * @param protocol `window.location.protocol` (e.g. `"http:"`, `"file:"`), or an
 *   empty string when `window` is unavailable.
 */
export function shouldUseHashRouter(
  singleFileEnv: string | undefined,
  protocol: string
): boolean {
  return singleFileEnv === "true" || protocol === "file:";
}
