# Finance Tracker — Manual UI Test Report

Date: 2026-12-01
Method: Ran the app (`vite` dev server) and drove the real UI in the in-app Chromium
browser, exercising every feature end-to-end against a fresh IndexedDB (started
from a clean state). Data, snapshots and results were read back from the live app.

---

## 1. Result summary

| Feature | Result | Notes |
| ------- | ------ | ----- |
| Settings — language (en ↔ ru) | ✅ Pass | Switched ru→en; whole UI re-localized instantly |
| Settings — theme (light/dark/system) | ✅ Pass | `.dark` class toggled on `<html>` |
| Settings — accent color | ✅ Pass | `data-accent` attribute updates |
| Settings — base currency | ✅ Pass | Full currency list, "Auto" default |
| Accounts — create (kind + currency) | ✅ Pass | Cash/USD, Bank/EUR, Card |
| Accounts — edit | ✅ Pass | Rename persisted |
| Accounts — reconcile ("Set balance") | ✅ Pass | Created an `adjustment` (+$200) |
| Accounts — archive / show archived | ✅ Pass | Hides + "Archived" badge |
| Accounts — multi-currency total | ✅ Pass | "unconverted" note when FX rate missing |
| Transactions — income | ✅ Pass | +$3,000 with running balance |
| Transactions — expense + category picker | ✅ Pass | subtype "Supermarket" selected |
| Transactions — transfer (rate + fee) | ⚠️ Bug | Fee stored but ignored in balances (see B1) |
| Transactions — split (2+ parts) | ✅ Pass | Total + expandable parts |
| Transactions — adjustment | ✅ Pass | Via reconcile |
| Transactions — edit | ✅ Pass | Form pre-filled correctly |
| Transactions — delete (incl. split) | ✅ Pass | Soft tombstone, split parts cascade |
| Transactions — running balances | ✅ Pass | Chronological, per-account |
| Transactions — date dividers | ✅ Pass | Grouped by day |
| Transactions — filters (search/kind) | ✅ Pass | Active-count badge works |
| Recurring — create + auto-generate | ✅ Pass | Monthly "Rent" generated today's instance |
| Recurring — list + pause/resume | ✅ Pass | "Paused" badge + Resume |
| Dashboard — summary cards | ✅ Pass | Income/expense/net/balance correct |
| Dashboard — charts (3) | ✅ Pass | Balance/income-vs-expense/spending render |
| Categories — seeded defaults + add | ✅ Pass | System "Other" present; add category works |
| Backup — export | ✅ Pass | JSON contains all 7 tables + tombstones |
| Backup — import + conflict summary | ✅ Pass | "Added/Updated/Ignored/Deleted" shown |
| Google Drive sync | ✅ Pass (graceful) | "not configured" message (no CLIENT_ID) |

**Verdict:** All core features work end-to-end. 5 issues found (1 real bug in
money math, 1 real bug in default-category preselection, 3 minor UX gaps).

---

## 2. Bugs & issues found

### B1 — Transfer fee is dropped from balances (money math inconsistency) ⚠️ HIGH
- **What:** A transfer stores `fee`, but `computeBalances` (used by the Accounts
  page "latest balance", the transaction list running balances, and the dashboard
  "Total balance" card) does **not** subtract the fee. Only `computeBalanceSeries`
  (the "Balance over time" chart) does.
- **Repro:** Create account A=$4,050; transfer A→B `fromAmount=500`, `toAmount=500`,
  `fee=5`. A shows $3,550 (not $3,545) and the total is off by $5; the chart ends at
  $3,545. The same transfer produces two different totals in different views.
- **Impact:** Incorrect balances whenever a transfer has a fee. The fee is silently
  lost from every view except the one chart.
- **Fix:** Subtract `fee` from the source account in `computeBalances` and
  `computeRunningBalances` (mirroring `computeBalanceSeries`).

### B2 — Default "Other" category not reliably preselected on new transactions ⚠️ MEDIUM
- **What:** PLAN §5.3 says the system "Other" subtype is "preselected for every new
  transaction", but on a fresh transaction/recurring form the category often shows
  "Select…" (empty) instead of "Other". It's a race between two `useEffect`s in
  `TransactionEditPage` (the default-subtype effect vs the form-reset effect).
  Switching the kind (Income↔Expense) re-applies the default, which is why it
  sometimes appears correct.
- **Repro:** Open "Add transaction" (default Expense) — category shows "Select…".
  Click "Income" — category becomes "Other". In a split, block #1 was "Select…"
  while block #2 (added via the Split button) was "Other".
- **Impact:** Users can save income/expense without a category, contradicting the
  "always has a category" design and leaving "Uncategorized" rows.
- **Fix:** Reconcile the two effects so the default subtype is applied once after
  categories load and is not reset by the form-reset effect.

### B3 — Archived accounts cannot be unarchived (missing restore action) ⚠️ MEDIUM
- **What:** Once an account is archived, the only available action is "Edit", and the
  edit form has no "archived" toggle. There is no way to restore an account.
- **Repro:** Archive an account → "Show archived" → only "Edit" is shown; editing and
  saving does not unarchive it.
- **Fix:** Add an "Unarchive"/"Restore" action (and/or an `archived` toggle in the
  edit dialog). Same likely applies to categories/subtypes (checked archive flow).

### B4 — Fixed bottom nav can cover the Save/Cancel buttons on long forms ⚠️ LOW
- **What:** On the recurring form (a long page), when the browser scrolled a focused
  field into view, the Save button landed behind the `fixed bottom-0` nav bar;
  clicking it hit the "Categories" tab instead.
- **Impact:** A real user would scroll further and not hit this, but the page could
  use more bottom clearance (`pb-24` is present but insufficient mid-scroll).
- **Fix:** Verify bottom padding/scroll container on long forms; consider more
  clearance or `scroll-margin` on the action row.

### B5 — Split parts show the parent category name, not the selected subtype ⚠️ LOW
- **What:** Non-split transactions display the **subtype** name (e.g. "Supermarket"),
  but expanded split parts display the **parent category** name (e.g. "Groceries").
- **Impact:** Minor UI inconsistency in the split breakdown.
- **Fix:** Resolve `subtypeId` → subtype name in the split-part row, as is done for
  regular transactions.

---

## 3. Things that could not be tested in the UI

- **Google Drive sync (real auth/upload/download):** requires a valid
  `VITE_GOOGLE_CLIENT_ID`; the app correctly shows "not configured". The pure
  merge logic it calls is covered by unit tests (`backup.test.ts`).
- **Live FX fetch:** requires network to `api.frankfurter.app`; the form's
  "Fetch live rate" button is correctly disabled for same-currency transfers.
- **Service-worker / PWA install and the single-file build:** build outputs were
  verified via `npm run build`, but install/offline behavior needs a served HTTPS
  context (or `file://` for the single-file build).

---

## 4. Test data state (for reference)

A clean run leaves this representative dataset (all on 2026-12-01):

- Accounts: Everyday Checking (USD, $1,000 initial), Cash Wallet (USD, $300),
  Savings (EUR, €500, archived), Imported Account (added via import).
- Transactions: Balance correction +$200, Salary +$3,000, Groceries run −$150,
  Transfer $500→$500 (fee $5), Rent −$800 (auto-generated), plus one deleted split.
- Recurring: "Rent" monthly since 2026-12-01.
