# Finance Tracker

Offline-first personal finance web app. All data lives in the browser (IndexedDB
via Dexie) and syncs snapshots to/from Google Drive. Ships as a **hosted PWA** and
as a **single portable HTML file**.

See `PLAN.md` for the full implementation plan.

## Tech stack

React + TypeScript · Vite · Tailwind CSS + shadcn/ui · Recharts · Dexie.js ·
Zustand · react-router-dom · i18next (en/ru) · vite-plugin-pwa · vite-plugin-singlefile

## Project layout

```
finance-tracker/
├─ index.html
├─ package.json
├─ vite.config.ts          # hosted PWA build
├─ vite.single.config.ts   # single-file build
├─ tailwind.config.ts
├─ components.json         # shadcn/ui
├─ Dockerfile              # multi-stage: Node build → Caddy serve
├─ Dockerfile.dev          # Node + Vite dev server (hot reload)
├─ docker-compose.yml      # local development
├─ docker-compose.prod.yml # production
├─ Caddyfile               # SPA fallback + static caching + gzip
├─ public/                 # PWA icons + manifest
└─ src/
   ├─ main.tsx / App.tsx
   ├─ db/                  # Dexie schema + seed
   ├─ types/               # entity interfaces
   ├─ services/            # domain services (accounts, categories, …)
   ├─ state/               # Zustand stores
   ├─ i18n/                # i18next setup + en/ru locales
   ├─ lib/                 # utils, currency list, date helpers
   ├─ components/          # ui/ + feature components
   ├─ pages/               # routed pages
   └─ hooks/
```

## Local development (Docker)

```sh
docker compose up          # Vite dev server with hot reload → http://localhost:5173
```

Requires Docker with the Compose plugin. The source tree is bind-mounted for live
reload; `node_modules` lives inside the container.

## Builds

```sh
npm run dev            # run Vite locally (no Docker)
npm run build          # hosted PWA bundle → dist/
npm run build:single   # single portable HTML file → dist-single/index.html
npm run preview        # preview the hosted build
```

## Production (Docker)

```sh
docker compose -f docker-compose.prod.yml up --build   # → http://localhost:8080
```

Build-time env vars are read from a local `.env` file (see `.env.example`),
e.g. `VITE_GOOGLE_CLIENT_ID`.

> **Note:** Service workers require a secure context (HTTPS) except on `localhost`.
> Caddy provides automatic HTTPS (Let's Encrypt) for real domains; for local
> testing, `localhost` and the default `:80` site are served over plain HTTP.

## License

[MIT](LICENSE)
