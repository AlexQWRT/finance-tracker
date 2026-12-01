# Finance Tracker — Implementation Plan

Offline-first personal-finance web app. All data lives in the browser (IndexedDB)
and syncs snapshots to/from Google Drive. It ships in **two build outputs**: a hosted
PWA (with service worker) and a **single portable HTML file** anyone can open directly.

> This document reflects the **current (implemented) design**. Sections marked
> "changed" capture decisions made after the original plan; they supersede the
> original text.

---

## 1. Goals

- A web app that installs as a PWA and works **fully offline**.
- A **single portable HTML file** build that anyone can open in a browser (no server).
- **Local-first**: all data stored in IndexedDB; no server required.
- Multi-account with per-account **currency**.
- Three transaction kinds: **income**, **expense**, **transfer** (with exchange rate).
  - A **split** is *not* a kind — it is an income/expense composed of several blocks
    (see §4 and §5.5). **(changed)**
  - A **balance adjustment** (correction) is an internal kind used for reconciliation.
- **Categories** are grouping headers; the *selectable* unit is the **subtype**
  (displayed as "category"). **(changed)**
- **Recurring transactions**: any income/expense/transfer (including splits) can be
  made repeating. **(changed)**
- **Dashboards** with charts and analytics.
- **Backup & sync**: export/import local files (covering *everything* the user can do),
  plus upload/download to Google Drive with folder selection and **conflict detection**
  (last-write-wins).

---

## 2. Tech Stack (decided)

| Concern        | Choice                                          |
| -------------- | ----------------------------------------------- |
| Framework      | React + TypeScript                              |
| Build          | Vite                                            |
| Styling/UI     | Tailwind CSS + shadcn/ui                        |
| Charts         | Recharts                                        |
| Local storage  | IndexedDB via **Dexie.js** + `dexie-react-hooks`|
| State          | Zustand (app/UI state) + Dexie live queries     |
| Routing        | react-router-dom                                |
| i18n           | `i18next` + `react-i18next` (en + ru)           |
| PWA/offline    | `vite-plugin-pwa` (service worker + manifest)   |
| Single-file    | `vite-plugin-singlefile` (inlined HTML build)   |
| Money math     | **decimal.js** (`lib/money.ts`) — precise arithmetic **(changed)** |
| IDs            | `crypto.randomUUID()`                           |
| Dates          | `date-fns` (dates stored as ISO strings)        |
| Drive auth     | Google Identity Services (GIS) — **placeholder CLIENT_ID** |
| Live FX (opt.) | frankfurter.app (no key)                        |

---

## 3. Architecture

```
browser
 ┌──────────────────────────────────────────────────────────┐
 │ React UI (shadcn/ui + Recharts)                          │
 │  ├─ Accounts      ├─ Transactions (income/expense/transfer)│
 │  ├─ Categories    ├─ Recurring                            │
 │  └─ Settings (backup/sync/theme/language)                 │
 ├──────────────────────────────────────────────────────────┤
 │ Application state: Zustand + dexie-react-hooks (live)    │
 ├──────────────────────────────────────────────────────────┤
 │ Domain services (typed repositories over Dexie):         │
 │  accounts / categories / subtypes / transactions /       │
 │  splitParts / syncMeta / recurring                       │
 ├──────────────────────────────────────────────────────────┤
 │ Dexie → IndexedDB                                        │
 ├──────────────────────────────────────────────────────────┤
 │ Backup service (JSON export/import + merge/conflict)     │
 │ GoogleDrive service (auth, folder pick, upload/download) │
 │ FX service (manual + optional live rates)                │
 │ Recurring service (occurrence generation)                │
 └──────────────────────────────────────────────────────────┘
                 ▲
        Service Worker (precache app shell, runtime caching)
```

**Offline model (two build targets):**
- **Hosted PWA** (`vite build`): the app shell (JS/CSS/fonts/icons) is precached by the
  service worker on install, so the app loads with no network. Data is always local.
- **Single-file build** (`vite build --single`): everything is inlined into one
  `index.html` — no external resources, so it works offline with **no service worker**.

Google Drive sync is the *only* feature requiring network, and it degrades gracefully.

**Navigation (changed):** bottom tab bar (Dashboard / Accounts / Transactions /
Categories / Settings); there is no top header. Language, theme, and accent are set in
Settings.

---

## 4. Data Model (Dexie schema)

```ts
class FinanceDB extends Dexie {
  accounts!:     Table<Account, string>;
  categories!:   Table<Category, string>;
  subtypes!:     Table<Subtype, string>;
  transactions!: Table<Transaction, string>;
  splitParts!:   Table<SplitPart, string>;
  syncMeta!:     Table<SyncMeta, string>;
  recurring!:    Table<RecurringTransaction, string>;

  constructor() {
    super("finance-tracker");
    this.version(1).stores({
      accounts:     "id, name, currency, archived, updatedAt",
      categories:   "id, name, kind, sortOrder, archived, updatedAt",
      subtypes:     "id, categoryId, name, sortOrder, updatedAt",
      transactions: "id, kind, accountId, parentId, date, updatedAt",
      splitParts:   "id, parentId, accountId, categoryId, updatedAt",
      syncMeta:     "key",
    });
    this.version(2).stores({
      // same as v1 plus:
      recurring:    "id, active, startDate, updatedAt",
    });
  }
}
```

### Entities

**Account**
```ts
interface Account {
  id: string;
  name: string;
  currency: string;        // ISO 4217, e.g. "USD"
  kind: "cash" | "bank" | "card" | "investment" | "other";
  initialBalance: number;  // starting balance in account currency
  color?: string;
  icon?: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;       // used for last-write-wins
  deleted?: boolean;       // sync tombstone
}
```
*Account balance is **derived**, never stored. The UI shows both the **initial**
balance and the **latest** (derived) balance. Editing the latest balance creates an
`adjustment` transaction for the difference (reconciliation).* **(changed)**

**Category** (grouping header; not directly selectable on a transaction)
```ts
interface Category {
  id: string;
  name: string;
  kind: "income" | "expense";
  color?: string;
  icon?: string;
  sortOrder: number;
  archived: boolean;
  system?: boolean;        // non-deletable default (e.g. "Other") **(changed)**
  createdAt: string;
  updatedAt: string;
  deleted?: boolean;
}
```

**Subtype** (the selectable unit, shown to the user as "category")
```ts
interface Subtype {
  id: string;
  categoryId: string;
  name: string;
  color?: string;
  sortOrder: number;
  system?: boolean;        // non-deletable default (e.g. "Other") **(changed)**
  createdAt: string;
  updatedAt: string;
  deleted?: boolean;
}
```

**Transaction**
```ts
type TxKind = "income" | "expense" | "transfer" | "adjustment"; // no "split" **(changed)**

interface Transaction {
  id: string;
  kind: TxKind;
  name?: string;            // optional user-facing name **(changed)**
  accountId?: string;       // income/expense/adjustment: the account
  categoryId?: string;      // derived from the selected subtype
  subtypeId?: string;       // the selected "category"
  amount?: number;
  // transfer fields:
  fromAccountId?: string;
  toAccountId?: string;
  fromAmount?: number;
  toAmount?: number;
  exchangeRate?: number;    // fromAmount / toAmount
  fee?: number;
  // split fields (split is an income/expense with multiple parts): **(changed)**
  isSplit?: boolean;
  splitTotal?: number;      // convenience: sum of parts
  // common:
  currency?: string;
  date: string;             // ISO date
  note?: string;
  tags?: string[];
  recurringId?: string;     // set when auto-generated from a recurring transaction
  createdAt: string;
  updatedAt: string;
  deleted?: boolean;
}
```

**SplitPart** (a block of a split income/expense)
```ts
interface SplitPart {
  id: string;
  parentId: string;         // references a split Transaction (isSplit: true)
  accountId: string;
  categoryId?: string;
  subtypeId?: string;
  amount: number;
  kind: "income" | "expense"; // always equals the parent's kind
  createdAt: string;
  updatedAt: string;
  deleted?: boolean;
}
```

**RecurringTransaction** (template; instances are materialized as Transactions)
```ts
type RecurrenceFrequency = "daily" | "weekly" | "monthly" | "yearly";

interface RecurringPart {
  accountId: string;
  categoryId?: string;
  subtypeId?: string;
  amount: number;
  kind: "income" | "expense";
}

interface RecurringTransaction {
  id: string;
  kind: "income" | "expense" | "transfer";
  name?: string;
  accountId?: string;
  categoryId?: string;
  subtypeId?: string;
  amount?: number;
  // transfer fields:
  fromAccountId?: string;
  toAccountId?: string;
  fromAmount?: number;
  toAmount?: number;
  exchangeRate?: number;
  fee?: number;
  currency?: string;
  parts?: RecurringPart[];   // present when the recurring is a split income/expense
  // recurrence:
  frequency: RecurrenceFrequency;
  interval: number;          // every N (days/weeks/months/years)
  startDate: string;         // first occurrence
  endDate?: string;          // optional end (inclusive)
  note?: string;
  tags?: string[];
  active: boolean;
  lastGeneratedAt?: string;  // idempotent generation cursor
  createdAt: string;
  updatedAt: string;
  deleted?: boolean;
}
```

**SyncMeta** (app-level key/value)
```ts
interface SyncMeta {
  key: string;   // e.g. "driveFolderId", "lastSyncAt", "rate:USD_EUR"
  value: unknown;
  updatedAt: string;
}
```

**Device-local preferences (not synced, in Zustand + `localStorage`):**
`baseCurrency`, `theme` (light/dark/system), `accent` (neutral/blue/green/purple/rose),
and the UI `language` (en/ru).

---

## 5. Feature Breakdown

### 5.1 Offline PWA + single-file build
- **Hosted build**: `vite-plugin-pwa` with `registerType: "autoUpdate"`, precaches the
  app shell; manifest with icons in multiple sizes.
- **Single-file build**: `vite-plugin-singlefile` inlines all JS/CSS/assets into one
  `index.html`; code-splitting disabled; base64-inlined assets.
- Both outputs use the same source; only the Vite config differs.

### 5.2 Accounts & currencies
- CRUD accounts; each has a currency (ISO list, ~170 currencies).
- Shows both **initial** and **latest (derived)** balance.
- **Reconciliation ("Set balance")**: entering the actual latest balance records an
  `adjustment` transaction for the difference. **(changed)**
- Archive (soft-hide) instead of delete.
- Global summary in a configurable **base currency** (auto = first account's currency);
  missing FX rates surface an "unconverted" note.

### 5.3 Categories & subtypes
- CRUD categories (income/expense) and nested subtypes; reorder via `sortOrder`;
  archive support; colors.
- **Only subtypes are selectable** on transactions, and they are presented to the user
  as "category". **(changed)**
- A **default non-deletable "Other" category** (income and expense) with an **"Other"
  subtype** exists (`system: true`), is seeded/ensured on startup, and is **preselected
  for every new transaction**. System items cannot be archived/deleted. **(changed)**

### 5.4 Transactions
- **Dedicated create/edit page** (no dialogs), with a kind selector:
  Income / Expense / Transfer. **(changed)**
- Optional **name** field. Typing a name searches existing transactions and offers
  suggestions; selecting one **resolves the type first**, then fills the type-specific
  fields (account/amount/category/subtype/tags for income/expense; from/to/amounts/rate/fee
  for transfers; parts for splits). **(changed)**
- **Category** is a single field (a popup listing categories → subtypes); only the
  selected subtype is stored and shown in the list. **(changed)**
- Transfer: from-account, to-account, from/to amount, exchange rate (manual or live
  fetch), optional fee.
- **List**: transactions grouped by date with **day dividers**, sorted newest-first
  within a day. **(changed)**
- **Running balance**: the account balance after the transaction is shown under its
  amount (except splits). Transfers show **both** the source and destination running
  balances. **(changed)**
- **Filters**: a "Filters" button (with active-count badge) opens a dedicated filters
  page (search, kind, account, category, date range); filter state lives in Zustand.
  **(changed)**
- Edit/delete; deletes are soft tombstones (split parents cascade to their parts).

### 5.5 Split transactions
- A split is **not a separate type**. In the income/expense form, a **"Split" button**
  adds extra blocks; each block = account + category + amount. One block → a simple
  transaction; 2+ blocks → a split (`isSplit: true` + `SplitPart`s). **(changed)**
- All parts share the parent's direction (income or expense).
- The parent total (`splitTotal`) is the sum of parts; the list shows it with an
  expandable part breakdown.
- Editable as a unit; deleting the parent deletes parts.

### 5.6 Dashboards & analytics
- Summary cards: total balance (base currency), income vs expense, net.
- Charts (Recharts): balance over time (area), income vs expense (bar), spending by
  category (pie).
- Period picker (this week/month/year/all/custom range).

### 5.7 Backup (local file)
- **Export**: serialize **all** tables (accounts, categories, subtypes, transactions,
  splitParts, syncMeta, recurring) to JSON; browser download
  (`finance-tracker-backup-<date>.json`). Includes `archived` flags and `deleted`
  tombstones. **(changed)**
- **Import**: validate, then **merge** with last-write-wins; tolerant of older backups
  that predate the `recurring` table.

### 5.8 Google Drive sync
- Auth via Google Identity Services token client (CLIENT_ID in `.env`/config).
- **Upload backup** to a chosen Drive folder; **download & import** prior backups.
- **Folder selection**: custom folder browser (Drive `files.list`); choice stored in
  `syncMeta`.
- Buttons: "Back up & upload" and "Download & import", plus a list of prior backups.
- **Conflict detection** on import: report *added*, *updated* (newer wins),
  *older-ignored*, and *deleted*; show a summary and apply.

### 5.9 Recurring transactions
- Any transaction (income, expense, transfer, **or split**) can be made repeating via a
  **"Make repeating"** toggle on the ordinary transaction form — there is no separate
  recurring form. **(changed)**
- Recurrence: frequency (daily/weekly/monthly/yearly) + custom **every N** interval,
  start date, optional end date. Weekly uses the start date's weekday; monthly/yearly
  clamp the day of month.
- **Auto-generate on open**: due/overdue occurrences are materialized into real
  Transactions (idempotent via `lastGeneratedAt`). Generated transactions are badged
  "auto-generated" (`recurringId`).
- A "Repeating transactions" list page shows templates with pause/resume/edit/delete.

### 5.10 Internationalization (English + Russian)
- Full UI localized via `i18next` + `react-i18next`; locales `en` (default) and `ru`.
- **Language switcher is in Settings** (not the header). **(changed)**
- All UI strings, date/number/currency formatting, chart labels, and validation/error
  messages follow the active locale.
- Preference is device-local (not part of synced data).

### 5.11 Exchange rates
- Manual: user enters a rate on every transfer (fully offline).
- Optional live fetch (frankfurter.app, no key); cached per currency pair.

### 5.12 Themes
- **Light / Dark / System** mode, plus **accent color** palettes
  (neutral, blue, green, purple, rose) that tint the primary color.
- Applied via `.dark` class and `data-accent` attribute on `<html>`; preferences are
  device-local. **(changed)**

---

## 6. Conflict Resolution (Last-Write-Wins)

- Every record has a UUID `id` and ISO `updatedAt` (set on every write).
- Merge rule per record: if a record exists in **both** source and target:
  - `source.updatedAt > target.updatedAt` → source overwrites.
  - otherwise → keep target (source is older, ignore).
- Missing on one side → copy (add) to the other.
- Soft-delete tombstones (`deleted: true`) propagate; a tombstone wins over a live
  record only when its `updatedAt` is newer. `archived` is an ordinary field and
  round-trips with the record. **(changed)**
- Deterministic and offline-safe (uses client clock).

---

## 6.5 Deployment (Docker)

- **Multi-stage Dockerfile**: `node:20-alpine` builds the Vite bundle
  (`VITE_GOOGLE_CLIENT_ID`, `VITE_FX_API` injected as build args → env), then copies
  `dist/` into `caddy:alpine`.
- **`Caddyfile`**: SPA fallback to `index.html`, long cache headers for hashed assets,
  gzip, service-worker-friendly caching.
- **`docker-compose.yml`**: single `finance-tracker` service mapping a host port
  (e.g. `8080:80`), with a healthcheck.
- **`.dockerignore`**: excludes `node_modules`, `.git`, `dist`, etc.

> **HTTPS note:** Service workers require a secure context (HTTPS) except on
> `localhost`. Caddy terminates TLS automatically for real domains (Let's Encrypt).

**Single-file build caveats** (when opened as a raw `file://` HTML):
- Service worker and PWA install are unavailable — but the app is fully self-contained.
- Google Drive sync is unavailable (`file://` OAuth is not allowed).
- IndexedDB works on `file://` in Chrome/Firefox; Safari may not persist it there.

---

## 7. Project Structure

```
finance-tracker/
├─ index.html
├─ package.json
├─ vite.config.ts
├─ vite.single.config.ts      # single-file build
├─ tailwind.config.ts
├─ components.json            # shadcn/ui
├─ .env.example
├─ Dockerfile / Dockerfile.dev
├─ docker-compose.yml / docker-compose.prod.yml
├─ Caddyfile
├─ .dockerignore
├─ public/ (icons, manifest.webmanifest)
└─ src/
   ├─ main.tsx                # seeds defaults + ensures system categories + generateRecurring()
   ├─ App.tsx                 # routes + theme/accent application
   ├─ db/
   │  ├─ db.ts                # Dexie schema (v1 → v2)
   │  └─ seed.ts              # default categories + ensureSystemCategories()
   ├─ types/index.ts          # entity interfaces
   ├─ services/
   │  ├─ accounts.ts
   │  ├─ categories.ts
   │  ├─ transactions.ts      # income/expense/transfer/adjustment + split + correction
   │  ├─ balance.ts           # derived balances, totals, series, running balances
   │  ├─ recurring.ts         # recurring CRUD + occurrence generation
   │  ├─ backup.ts            # export/import/merge (conflict detection)
   │  ├─ drive.ts             # Google Drive auth + up/download + folder pick
   │  └─ fx.ts                # manual + optional live rates
   ├─ state/
   │  ├─ ui.ts                # theme/accent/baseCurrency (persisted)
   │  └─ filters.ts           # transaction list filters
   ├─ i18n/ (index.ts, locales/en, locales/ru)
   ├─ lib/ (currencies.ts, dates.ts, money.ts, utils.ts)
   ├─ components/
   │  ├─ ui/                  # shadcn/ui + dialog/select/table/textarea
   │  ├─ layout/AppShell.tsx  # bottom navigation
   │  └─ CategoryPicker.tsx   # category popup (categories → subtypes)
   ├─ pages/
   │  ├─ DashboardPage.tsx
   │  ├─ AccountsPage.tsx
   │  ├─ TransactionsPage.tsx
   │  ├─ TransactionEditPage.tsx  # unified create/edit (+ recurring mode)
   │  ├─ FiltersPage.tsx
   │  ├─ RecurringPage.tsx
   │  ├─ CategoriesPage.tsx
   │  └─ SettingsPage.tsx     # backup/sync/theme/accent/language
   └─ hooks/ (useAccounts, useCategories, useBaseCurrency, useLiveQuery)
```

---

## 8. Implementation Status

| Phase | Scope | Status |
| ----- | ----- | ------ |
| **0. Scaffold** | Vite + React + TS, Tailwind, shadcn/ui, react-router, PWA + single-file, Dexie, Zustand, Recharts, i18next | ✅ Done |
| **1. Data layer** | Dexie schema + typed repositories + seed defaults + migrations | ✅ Done |
| **2. Accounts & currencies** | Account CRUD + currency list + initial/latest balance + reconciliation | ✅ Done |
| **3. Categories & subtypes** | Category/subtype CRUD, ordering, colors, system "Other" | ✅ Done |
| **4. Transactions (basic)** | Income/expense CRUD, list + date dividers + running balance + filters page | ✅ Done |
| **5. Transfers** | Transfer flow with exchange rate + fee + live rate | ✅ Done |
| **6. Split transactions** | Split button within income/expense (no separate type) | ✅ Done |
| **7. Dashboard** | Summary + Recharts analytics + period picker | ✅ Done |
| **8. Backup (local)** | JSON export/import + merge/conflict summary (all tables) | ✅ Done |
| **9. Google Drive sync** | GIS auth, folder selection, upload, download/import | ✅ Done |
| **10. Recurring transactions** | Integrated into the form, auto-generate on open, split support | ✅ Done |
| **11. Themes & polish** | Light/dark/system + accents, precise math (decimal.js), full en/ru | ✅ Done |
| **12. Docker & single-file** | Dockerfile, Caddyfile, docker-compose, single-file build | ✅ Done |

---

## 9. Key Design Decisions & Risks

- **Balance is always derived**, not stored — single source of truth is the transaction
  list. Recompute is acceptable at this scale.
- **Precise money arithmetic** via `decimal.js` (`lib/money.ts`) — all balance
  accumulation, conversion, split totals, and reconciliation deltas avoid binary
  floating-point drift. Amounts remain stored as numbers.
- **Split is a modifier, not a kind** — a split is an income/expense with `isSplit` +
  parts, so kind semantics stay simple and splits inherit their direction. **(changed)**
- **Subtypes are the selectable "category"** — the parent category only groups subtypes
  in the picker. The transaction stores the subtype and derives the parent `categoryId`
  for reporting. **(changed)**
- **System "Other" category** — a non-deletable, preselected fallback so every
  transaction always has a category; seeded and ensured on startup. **(changed)**
- **Client clock for `updatedAt`** — deterministic merge, but clock skew across devices
  could mis-order edits; mitigated with UTC ISO strings.
- **Currency conversion** for cross-currency totals requires a rate for every pair; we
  default to the latest known rate and surface "unconverted" when a rate is missing.
- **Recurring generation is idempotent** — `lastGeneratedAt` prevents duplicates; each
  generated transaction carries `recurringId` and is marked auto-generated.
- **Drive API scopes**: minimal `drive.file` scope (app files only).
- **Single-file size**: inlined HTML embeds React + Recharts + all code (a few MB).

---

## 10. Future / Out of Scope (initial)

- Multi-user / cloud database backend
- Bank/CSV import
- Budgets
- Data encryption-at-rest for backups (optional password)
- End-to-end tests (Playwright)

---

## 11. Open Questions (non-blocking)

1. **Base currency** — a setting, defaulting to the first account's currency (assumed: yes).
2. **Backup encryption** — no password for v1 (assumed; future work).
3. **Mixed-direction splits** — resolved: splits are income/expense only (a split part
   is never a transfer; a split is a single direction). **(changed)**
4. **System category localization** — the non-deletable "Other" is stored as literal
   English text (consistent with seeded user-data names); localizing system names is
   possible future work.
