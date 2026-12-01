# Finance Tracker — Test Report

Generated: 2026-12-01

## 1. Summary

| Metric | Value |
| ------ | ----- |
| Test framework | Vitest 2 (`vitest run`) |
| Test environment | `jsdom` + `fake-indexeddb` (Dexie runs against a real in-memory IndexedDB) |
| Test files | 14 |
| Tests | **87 passed / 0 failed** |
| Type check | `tsc -b --noEmit` ✅ (0 errors) |
| Production build | `npm run build` ✅ (PWA bundle + service worker generated) |
| Coverage (statements) | **60.27%** (2569 / 4262) |
| Coverage (branches) | 66.97% |
| Coverage (functions) | 40.00% |
| Coverage (lines) | 60.27% |

All tests are deterministic, offline, and run in Node with no browser or network
dependency (Google Drive network calls are the only untested surface — see §7).

---

## 2. What was added

### 2.1 Test infrastructure
- **`vitest.config.ts`** — dedicated test config (kept separate from `vite.config.ts`
  so the PWA plugin never loads during tests), `jsdom` environment, `@` alias, and a
  coverage scope limited to `src/`.
- **`src/test/setup.ts`** — global setup:
  - `fake-indexeddb/auto` (Dexie/IndexedDB in Node),
  - `@testing-library/jest-dom` matchers,
  - i18n initialization,
  - `ResizeObserver` + `matchMedia` stubs (jsdom gaps for Recharts/theme),
  - a fresh empty database before every test.
- **`package.json`** scripts: `test`, `test:watch`, `test:coverage`.

New dev dependencies: `vitest`, `@vitest/coverage-v8`, `fake-indexeddb`, `jsdom`,
`@testing-library/react`, `@testing-library/jest-dom`.

### 2.2 React Error Boundary
- **`src/components/ErrorBoundary.tsx`** — a React error boundary that catches
  render/lifecycle errors from the routed pages and shows a localized fallback
  ("Something went wrong" + a "Try again" button) instead of a blank screen.
- Wired into **`src/App.tsx`** around the page `<Routes>`, so the bottom navigation
  stays visible while only the page content is replaced on error.
- New i18n keys `errors.genericTitle` / `errors.reload` added to **en** and **ru**.

---

## 3. Test files

| File | Focus | Tests |
| ---- | ----- | ----- |
| `src/lib/money.test.ts` | `money` / `round2` / `add` / `sub` / `mul` / `div` / `sum` (decimal.js) | 4 |
| `src/lib/currencies.test.ts` | currency list integrity, `findCurrency`, `currencySymbol` | 5 |
| `src/lib/dates.test.ts` | `formatMoney`, `formatDate`, `nowISO` | 3 |
| `src/state/filters.test.ts` | filters store + `activeFilterCount` | 3 |
| `src/services/accounts.test.ts` | account CRUD, archive, soft-delete, `updatedAt` bump | 5 |
| `src/services/categories.test.ts` | category/subtype CRUD, ordering, soft-delete | 4 |
| `src/services/transactions.test.ts` | income/expense, transfer, adjustment, split create/update/delete cascade | 9 |
| `src/services/balance.test.ts` | derived balances, totals (windowed), cross-currency, series, running balances | 12 |
| `src/services/fx.test.ts` | `pairKey`, manual/live rates, caching, error paths | 7 |
| `src/services/backup.test.ts` | export/validate/import, last-write-wins merge, tombstones | 11 |
| `src/services/recurring.test.ts` | CRUD + occurrence generation (idempotent, frequencies, end date, splits) | 9 |
| `src/db/seed.test.ts` | `seedIfEmpty`, `ensureSystemCategories`, idempotency | 4 |
| `src/components/ErrorBoundary.test.tsx` | render, catch, localized fallback, recovery/retry | 3 |
| `src/pages/smoke.test.tsx` | every routed page mounts without crashing | 8 |

---

## 4. Feature coverage (mapped to PLAN.md)

| PLAN feature | Status | Evidence |
| ------------ | ------ | -------- |
| §5.2 Accounts & currencies (CRUD, archive, reconciliation) | ✅ | `accounts.test.ts`, `balance.test.ts`, `transactions.test.ts` (adjustment) |
| §5.3 Categories & subtypes (CRUD, system "Other") | ✅ | `categories.test.ts`, `seed.test.ts` |
| §5.4 Transactions (income/expense, list ordering) | ✅ | `transactions.test.ts` |
| §5.5 Transfers (exchange rate, fee) | ✅ | `transactions.test.ts` (transfer), `fx.test.ts` |
| §5.5 Split transactions (2+ parts, cascade delete, edit-in-place) | ✅ | `transactions.test.ts` |
| §5.6 Dashboards & analytics (totals, series) | ✅ (logic) | `balance.test.ts`; UI smoke in `smoke.test.tsx` |
| §5.7 Backup (export/import/merge, conflict detection) | ✅ | `backup.test.ts` |
| §5.8 Google Drive sync | ⚠️ partial | `fx`/merge logic tested; network/OAuth not unit-tested (§7) |
| §5.9 Recurring transactions (auto-generate, idempotent, split/transfer) | ✅ | `recurring.test.ts` |
| §5.11 Exchange rates (manual + live, caching) | ✅ | `fx.test.ts` |
| §6 Conflict resolution (last-write-wins, tombstones) | ✅ | `backup.test.ts` |
| Cross-cutting: precise money math (decimal.js) | ✅ | `money.test.ts`, `balance.test.ts` |
| Cross-cutting: error resilience | ✅ | `ErrorBoundary.tsx` + `ErrorBoundary.test.tsx` |

---

## 5. Coverage by area

| Area | Statements | Notes |
| ---- | ---------- | ----- |
| `src/lib` | **100%** | money, dates, currencies, utils |
| `src/db` | **100%** | schema + seed |
| `src/state` | **100%** | filters, ui |
| `src/services` | **75.92%** | accounts/categories/transactions/fx 100%, recurring 98.7%, balance 88.4%, backup 86.4%; `drive.ts` 6.1% (network) |
| `src/hooks` | **90.9%** | exercised via page smoke tests |
| `src/pages` | **47.29%** | render-level smoke tests (not deep interactions) |
| `src/components/ui` | **74.02%** | exercised via page smoke tests |
| `src/components/ErrorBoundary.tsx` | **100%** | unit-tested directly |

---

## 6. Error boundary

The new `ErrorBoundary` (class component under a `useTranslation` wrapper):

- catches errors via `getDerivedStateFromError` and logs `componentDidCatch`;
- renders a localized `role="alert"` fallback with a retry button;
- resets on retry (`setState({ error: null })` + optional `onReset` callback);
- wraps the page `<Routes>` only, so navigation stays usable.

Tests verify: normal rendering, fallback rendering on throw, localized copy, and
recovery after retry (verified with a component that throws, is fixed, then retried).

---

## 7. Known gaps / limitations

1. **Google Drive (`services/drive.ts`)** — OAuth and `fetch`-based up/download are
   not unit-tested; they require a browser GIS context and network. The pure merge
   logic they call (`backup.ts`) is fully covered. (PLAN §5.8 already requires a
   real `CLIENT_ID`.)
2. **Deep page interactions** — page tests are render-level smoke tests; they assert
   each page mounts without crashing. Form submit flows, filtering, and dialogs are
   covered at the service level rather than through the DOM.
3. **End-to-end browser tests (Playwright)** — explicitly out of scope in PLAN §10;
   not included.
4. **Recharts** — chart rendering produces benign "width/height should be > 0"
   warnings under jsdom (no layout engine); assertions don't depend on chart pixels.

---

## 8. How to run

```sh
npm test                # unit/component tests (Vitest, 91 tests)
npm run test:coverage   # unit tests + coverage report
npm run test:e2e        # end-to-end UI tests (Playwright, 20 tests)
npm run test:e2e:headed # E2E with a visible browser
npm run typecheck       # tsc -b --noEmit
npm run build           # verify the production build still passes
```

### End-to-end (Playwright)

`npx playwright test` (or `npm run test:e2e`) drives the real app in headless
Chromium, mirroring the manual checks in `MANUAL_TEST_REPORT.md`. It runs against
the Vite dev server (started automatically, or reuses one already on :5173). Each
test uses a fresh browser context, so IndexedDB starts clean and the app seeds its
defaults on first load.

- `e2e/accounts.spec.ts` — create/edit/reconcile/archive-restore, multi-currency
- `e2e/transactions.spec.ts` — income/expense/transfer-fee/split/delete/filters,
  plus the "Other" default-category regression
- `e2e/recurring.spec.ts` — create + auto-generate + pause/resume
- `e2e/dashboard.spec.ts` — summary cards + charts
- `e2e/settings.spec.ts` — language/theme/accent, backup export & import

First run requires the Chromium browser once: `npx playwright install chromium`.

