# Tech Context — Ops Companion

## Locked Stack (from `SPEC.md` §2)

| Concern | Choice | Notes |
|---|---|---|
| UI | React + **TypeScript** + Vite | Lean state via React Context + hooks; **no Redux, no MUI/Ant** |
| Styling | Tailwind CSS **or** local CSS custom properties | Must be bundled locally, zero-CDN |
| Icons | `lucide-react` | Bundled locally, never a CDN font/icon request |
| 2D viewer | Leaflet with `L.CRS.Simple` | Single active sheet overlay, pins as overlay layer |
| 3D viewer (Phase 2) | Three.js (`GLTFLoader`, `OrbitControls`, `Raycaster`) | Y-up, 1 unit = 1 m, mesh-name lookup |
| Local persistence | **Dexie 4.4.7** (`dexie ^4.4.7`, installed in 1C) | `ops-companion` DB, 7 stores, `version(1)`; never `localStorage` for user data |
| PWA / offline | `vite-plugin-pwa` (Workbox) | Two-tier caching, see `.clinerules/02-pwa-and-storage.md` |

**Heavy dependencies require asking first** (`.clinerules/01-architecture.md`).

## Air-Gapped / Zero-CDN Rule

No Google Fonts, no `unpkg`, no `cdnjs`, no external APIs, no telemetry, no analytics.
All fonts, icons, CSS and JS are bundled. The only network origin the app may talk to is its
own local server. Build strictly against the synthetic pack in `public/unit-data/`.

## Current Environment State (verified 2026-12-27)

- **Node `v26.15.1` / npm `11.21.3`** — installed via **nvm** (`~/.nvm`), satisfying the
  project's `vite 8` requirement (`^20.19.0 || >=22.12.0`).
- `python3` (`/usr/bin/python3`) with **Pillow 10.2.0** — used by `scripts/demo.py` and
  `scripts/make_icons.py`.
- **Firefox 162** is installed (`/usr/bin/firefox`) — used for headless checks at 393×852 and
  412×915. No Playwright/Selenium/geckodriver is installed; the 1B verification used a
  throw-away `/tmp` harness (Node same-origin proxy → iframe page with a multi-step scenario
  runner → `/__report` POST, held open by a `/hold?ms=` image). It is not committed.
- The 1C harness lives in `/tmp/ops-harness` (Node static server for `dist/` + scenario runner
  + `run.sh <w> <h>`; fresh Firefox profile per run). It is not committed — the 3 service-worker
  scenarios need `dist/`, so run `npm run build` before it.
- Project scaffolded in Phase 1A: `package.json`, `vite.config.ts`, `tsconfig*.json`,
  `index.html`, `src/`, `scripts/`, `public/icons/`.

### Installed versions (Phase 1A lockfile)

| Package | Version | Package | Version |
|---|---|---|---|
| `react` / `react-dom` | 19.3.1 | `vite` | 8.4.6 |
| `leaflet` | 1.9.4 | `@vitejs/plugin-react` | 6.4.0 |
| `lucide-react` | 1.96.0 | `vite-plugin-pwa` | 2.0.0 |
| `dexie` | 4.4.7 | `@types/leaflet` | 1.9.23 |
| `typescript` | 7.1.2 | `@types/react` | 19.3.4 |
| `@types/react-dom` | 19.3.0 | `@types/node` | 26.6.12 |

Not installed on purpose: `dexie-react-hooks` (plain context/hooks instead), Three.js (Phase 2),
Tailwind (CSS custom properties chosen), any font package, any test runner.

Bundle after 1C (vite 8.4.6): `dist/assets/index-*.js` 592.41 kB (gzip 179.91 kB) — Dexie adds
~70 kB and trips Vite's 500 kB chunk warning (build still exits 0).

### Styling / font decision

- Hand-written CSS custom properties in `src/styles/tokens.css` (+ `base.css`, `viewer.css`,
  `search.css`, `tags.css`, `assets.css`); night is the default, `[data-theme='day']` is a
  high-contrast sunlight palette.
- **System font stack** (`system-ui, -apple-system, 'Segoe UI', Roboto, …`) → Roboto on
  Android, zero font files, zero requests. A self-hosted `.woff2` can be added later if a
  branded face is wanted (needs a licensing decision).

## Dev / Build / Test Commands

```bash
npm install                          # install the locked dependency set
npm run dev -- --host                # Vite dev server, reachable from phone on same LAN
npm run build                        # tsc -b && vite build (also runs Workbox generateSW)
npm run preview                      # serve dist/ for PWA + service-worker verification
npm run verify:urls                  # zero-external-URL gate (index.html, src/, dist/)
python3 scripts/make_icons.py        # regenerate public/icons/*.png (Pillow only)

scripts/pack-wizard.sh               # interactive real-pack menu (steps 1-9)
scripts/01-setup-env.sh              # tool check + lightweight venv (openpyxl only)
scripts/02-rasterize-pdf.sh          # PDF -> drawings/*.png + starter manifest
scripts/03-convert-unit.py           # spreadsheet -> manifest/tags/interlocks/legend JSON
scripts/04-validate-pack.py          # stdlib-only pack contract validator
scripts/05-merge-pin-overrides.py    # backup pinOverrides/customTags -> tags.json
scripts/06-build-real.sh             # build dist/ with a pack, restore demo via traps
scripts/07-deploy-phone.sh           # adb reverse + preview; --clean-dist [--rebuild-demo]
```

## Real-Pack Pipeline (local, 2026-12-28)

- **Config caps raised for real packs** (`vite.config.ts`): `maximumFileSizeToCacheInBytes`
  **10 MiB** (`10 * 1024 * 1024`) and `drawings-v1` runtime `maxEntries` **100** (was 5 MiB /
  32). Precache globs + `globIgnores` unchanged.
- **Ignore hardening:** `.gitignore` adds `*.xls`, `*.csv`, `*.bak` (plus existing
  `public/real-unit-data/`, `unit10-private/`, `backups/`, `dist/`, `node_modules/`, `.env*`);
  `.clineignore` mirrors them and adds `node_modules/` (never blocks `public/unit-data/`).
- **Toolchain** (`scripts/01..07`, `scripts/lib/common.sh`, `scripts/pack-wizard.sh`, docs in
  `docs/REAL-DATA-RUNBOOK.md`): pure Bash + Python stdlib; `openpyxl` (and opt-in `pyxlsb`)
  only inside the lightweight venv (`~/Documents/unit10-private/.venv`, `--venv PATH`);
  `05`/`06`/`07`/`04` are stdlib-only; every path variable is quoted and interactive paths are
  sanitized (quotes, whitespace, `~`, `\ ` / `\&`).
- **Tooling environment:** `pdftoppm`/`pdfinfo` (poppler-utils), `python3` 3.12, `node`
  v26.15.1, `npm` 11.21.3, `adb` present; `pngquant` missing (optional); `openpyxl`/`pyxlsb`
  not installed on the dev box yet (CSV path fully tested; `.xlsx`/`.xlsb` fail with install
  guidance until `01-setup-env.sh` runs).
- **Contracts encoded in `04-validate-pack.py`:** manifest fields, unique sheet ids,
  `type ∈ {pid, plot}` (src only supports those), normalized `drawings/*.png` without
  traversal, PNG magic + IHDR vs manifest `(w,h)`, sheet count ≤ `drawings-v1 maxEntries`,
  tags with all 21 required keys + optional v2 fields, finite non-bool `[0,1]` coords,
  sheet/interlock refs, `"HOLD"`-compatible alarms, JSON size ≤
  `maximumFileSizeToCacheInBytes`; no tag IDs/descriptions printed unless `--verbose`.

### Android test procedure

1. Phone + PC on the same network: browse to `http://<pc-lan-ip>:5173`, **or**
2. USB with `adb reverse tcp:5173 tcp:5173` then browse `http://localhost:5173`
   (required for secure-context PWA install + service worker).
3. Chrome menu → *Install app* → launch from home screen.
4. Switch to **Airplane Mode** and confirm: shell loads, JSON loads, sheets load (post-download),
   notes persist across app kill.
5. Target viewports: **393–412px** portrait (Poco F3 / Realme C67).

## Data Pack Facts (`public/unit-data/`)

- `manifest.json` — `unitName`, `unitCode`, `sourceRev: "SYNTH-Rev0"`,
  `coordinateSystem { pid2d: "normalized-0-to-1-top-left-origin",
  model3d: "threejs-y-up-1-unit-eq-1-meter" }`, `units {pressure, temperature, flow, level}`,
  `sheets[]` (3 entries: 2× `type: "pid"`, 1× `type: "plot"`), `model3d { file, status: "placeholder" }`.
- `tags.json` — **15 synthetic records**: 13 `active`, 1 `inactive`, 1 `dismantled`.
  Types: 6 `equipment`, 4 `instrument`, 4 `valve`, 1 `interlock`.
- `interlocks.json` — 2 entries (`I-1040` voting `1oo1` on `SYN-PID-001`, `I-2010` voting
  `2oo3` on `SYN-PID-002`; 5 tags link to `I-2010`, `PT-104` + `C-101` link to `I-1040`).
- `legend.json` — `fluids` (P/HC/SW/CW/BD/CD), `insulation` (IH/IS/IT), `isaPrefixes`
  (PT, PI, PV, LT, LV, TI, UV, PSV). Line decoding parses `size"-FLUID-SEQ-SUFFIX`
  (e.g. `8"-HC-1002-CS`); `CS`/`SS` are not in the legend and render verbatim.
- `location.meshName` and `location.coords3d` are **null** for `C-901` and `P-009A` — the TS
  mirror declares both nullable and the UI renders `—`.
- `drawings/` — 3 PNGs, each 4000×2800, ~76–92 KB (synthetic grid + boxes + **pre-drawn orange
  markers and small labels at each tag's normalized coordinates** — Leaflet pins land exactly
  on those drawn markers). Runtime-cached only, never precached.
- `models/` — **empty** (not even tracked by git); `models/unit-dummy.glb` referenced by
  manifest is missing (Phase 2 will generate it). The 3D tab is a placeholder that reads
  `manifest.model3d` and never attempts to load the file.
- `scripts/demo.py` — generator for all of the above (rewrites JSON, then draws the PNGs). Lives
  outside `public/` so it never ships in `dist/`; it still hardcodes
  `Path.home() / "Desktop/Ops-companion/public/unit-data"` (cosmetic cleanup pending).

## Schema Reference (synthetic fixtures — synthetic only)

### Tag record (`tags.json[]`, 21 keys)
`tag`, `altTags[]`, `description`, `equipmentType` (`equipment|instrument|valve|interlock`),
`subtype`, `status` (`active|inactive|dismantled`), `loop`, `keywords[]`,
`service`, `lineNumber` (nullable), `hazards[]`, `normalRange`
(`{value,min,max,unit} | null`), `alarms {LL,L,H,HH}` (number | `"HOLD"` | null),
`interlocks[]`, `failAction` (`FO|FC|FL|null`), `location`
(`{area, elevation, access, meshName, coords3d[3]} | null`),
`sheets[]` (`{sheetId, x, y}` normalized), `offPageLinks[]`
(`{direction:"from"|"to", label, sheetId, x, y}`), `isolation`
(`{upstream, downstream, bypass, drain, vent} | null`), `sourceRev`, `fieldNotes`.

App-side (IndexedDB) data is modelled in `src/db/opsDb.ts` (`SettingRow`, `RecentRow`,
`PinnedRow`, `PinOverrideRow`, `FieldNoteRow`, `PhotoRow`, `CustomTagRow`) — local tags get
`verificationStatus: 'source-unverified'` and `sourceRev: 'LOCAL'` when expanded to a
`TagRecord`; user notes, photos and pin overrides live only in those stores.

### Interlock record
`{ id, trigger, voting, actions[], sourceSheet }`

### Built-in edge-case fixtures (use these as the test matrix)
- Noise cluster for fuzzy search: `PT-104` / `PV-104` / `PI-104` (query `104`).
- Multi-sheet tag (appears on PID-001 **and** PID-002): `PV-104`.
- Off-page jump: `PT-104` → `SYN-PID-002` `[0.14, 0.42]`.
- Alarm strings: `TI-105` has `H: "HOLD"`, `HH: "HOLD"` (must render as muted badge, never `NaN`).
- Full alarm range `LL/L/H/HH`: `LT-202`.
- Fail actions: `PV-104`→`FO`, `UV-201`→`FC`, `LV-202`→`FL`.
- LOTO payload: `PSV-101` (includes `(CSO)` / `(CSC)` text), `P-101A`/`P-101B`.
- Status filtering: `C-901` (`inactive`), `P-009A` (`dismantled`, and has **no** `sheets[]` entry).
- Interlock letter-I vs digit-1: `I-2010` (also links 5 tags).
- 3D mesh names present in data: `C_101`, `DECK_03`, `E_102`, `P_101A`, `P_101B`, `V_002A`.
- Areas for the ASSETS grouping: `Column C-101`, `Exchanger Rack`, `Main Structure`,
  `Pump Bay / V-102`, `Pump Row A`, `Reflux Drum V-102`, `Structure East`, `West Pad`.
