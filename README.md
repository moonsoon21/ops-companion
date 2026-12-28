# Ops Companion

Offline-first Android mobile PWA reference tool for process operators to search and locate plant instruments, valves, equipment, safety interlocks, and line specs from local drawings and structured data packs.

## Scope & Constraints

- **Offline & zero-CDN:** App shell and JSON data are precached locally; no external CDN calls, login, or cloud sync.
- **Read-only reference pack:** Static drawings and JSON files under `public/unit-data/` are never modified by the app.
- **Local user layer:** Theme, bookmarks, recents, pin moves, notes, compressed photos, and local custom tags persist in IndexedDB via Dexie (no `localStorage` or `sessionStorage`).
- **Out of scope by design:** Shift handover logs, OCR, AI chat, AR, live DCS feeds, accounts, and cloud sync.

## Status

| Phase | Scope | Status |
|---|---|---|
| **1A** | PWA shell, Night/Day theme, Leaflet `L.CRS.Simple` 2D viewer, Invert Sheet, Sheet Picker, Legend modal, read-only pins | Complete |
| **1B** | Prefix-insensitive fuzzy search, 3-second compact cards, Tag Details, interlock modal, `ASSETS` directory, history-synced `opsDepth` Back stack | Complete |
| **1C** | Dexie v4.4.7 IndexedDB persistence, locked Pin Edit Mode (tap-to-reposition & `LOCAL` tags), field notes & compressed photos with Lightbox, offline sheet downloader, storage/persist readout, 1-tap JSON backup/restore | Complete |
| **2** | Three.js 3D viewer and `LOCATE IN 3D` camera fly-to | Pending |

## Tech Stack

- React 19.3.1 · TypeScript 7.1.2 · Vite 8.4.6 (`vite-plugin-pwa` 2.0.0)
- Leaflet 1.9.4 (`L.CRS.Simple` pixel-coordinate drawing viewer)
- Dexie 4.4.7 (local IndexedDB across 7 stores)
- `lucide-react` 1.96.0 · hand-written CSS custom properties
- Node.js 26 LTS (via `nvm`)

## Common Commands

```bash
npm install            # Install dependencies
npm run dev            # Start local dev server (Service Worker inactive in dev)
npm run build          # Type-check (tsc -b) and build production bundle to dist/
npm run preview        # Serve dist/ locally with active Service Worker
npm run verify:urls    # Verify no external http(s) URLs exist outside the exact allowlist
```

Additional storage check:

```bash
grep -rnE 'localStorage|sessionStorage' src/ index.html
```

## Testing on Android Chrome via USB (no router needed)

1. Build and serve the production bundle on PC:
   ```bash
   npm run build && npm run preview
   ```
2. With USB debugging enabled on the phone and the cable connected:
   ```bash
   adb devices
   adb reverse tcp:4173 tcp:4173
   ```
3. Open `http://localhost:4173` in Android Chrome, install via **Add to Home screen → Install**, open **Settings → Download All Sheets Offline**, then test in Airplane Mode.

## Data Layout & Privacy

- `public/unit-data/` — **Synthetic test pack only** (`manifest.json`, `tags.json`, `interlocks.json`, `legend.json`, `drawings/*.png`, placeholder `models/` path).
- `~/Documents/unit10-private/` — Real plant PDFs and spreadsheets stay quarantined locally, outside Git and coding agents (ignored via `.gitignore` along with `public/real-unit-data/`, `backups/`, `*.pdf`, `*.xlsx`, `*.xlsb`, `*.dwg`, `*.nwd`, `*.nwf`, and `.env` files).
- Precache covers the app shell and JSON data (16 entries for the demo pack; `maximumFileSizeToCacheInBytes` is 10 MiB so a large real `tags.json` still precaches); drawing PNGs are cached on demand or via **Download All Sheets Offline** under the `drawings-v1` runtime cache (`maxEntries: 100`, CacheFirst).
- **Real-pack build pipeline:** `scripts/pack-wizard.sh` walks through tool check → PDF rasterize → spreadsheet mapping/convert → pack validation → `dist/` build (demo pack temporarily swapped and restored) → USB deploy (`adb reverse` + `npm run preview`) → merge field pin overrides from an exported backup → clean `dist/`. See `docs/REAL-DATA-RUNBOOK.md`.
- Backups are exported as a single versioned `.json` file containing all 7 Dexie stores (photos encoded as base64 data URLs). Clearing Chrome site data or uninstalling the PWA deletes IndexedDB data.

## Documentation

- `SPEC.md` — Product and technical specification
- `memory-bank/` — Architecture decisions and phase verification logs (`phase-1a.md`, `phase-1b.md`, `phase-1c.md`)
