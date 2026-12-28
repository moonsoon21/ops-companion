# System Patterns — Ops Companion

> Status note: **Phase 1A** (shell + 2D viewer), **Phase 1B** (search drawer, compact card,
> Tag Details, interlock modal, ASSETS directory, overlay stack) and **Phase 1C** (Dexie
> persistence, Pin Edit mode, field notes & photos, lightbox, offline download, backup) are
> shipped. Sections 1–7, 9 and 10 describe shipped code; section 8 (Three.js) is still the
> Phase 2 target pattern. See `phase-1a.md`, `phase-1b.md` and `phase-1c.md` for file maps and
> verification logs.

## Layered Architecture

```text
public/unit-data/            Static, swappable, synthetic data pack (JSON + PNG + GLB)
        │ fetch (same origin only)
        ▼
src/types/                   TS interfaces mirroring the JSON contract
        │
        ▼
src/data or src/store/       Loader + normalization (manifest/tags/interlocks/legend)
        │                     ↳ search index built once at boot
        ▼
React Context + hooks        Lean global state (unit data, active sheet, filters, UI stack)
        │                     No Redux, no MUI/Ant
        ├──────────────┬──────────────┬───────────────┐
        ▼              ▼              ▼               ▼
src/components/pid/   src/components/   src/components/  src/components/ (shell)
 (Leaflet)             viewer3d/         plot uses pid/   topbar, tabs, search,
                       (Three.js)        viewer           card, sheets, settings
        │                                              │
        └─────────────── IndexedDB (src/db/) ──────────┘
                 notes · photos · customTags · pins/overrides · watchlist · recents
```

## Key Technical Decisions & Patterns

### 1. Normalized 2D coordinates (never pixels)
- Pins, off-page links, and saved coordinates are stored as `[0.0–1.0]` relative to image
  width/height with a **top-left origin** — matches `manifest.coordinateSystem.pid2d`
  (`normalized-0-to-1-top-left-origin`).
- Leaflet `L.CRS.Simple` is configured so image pixels map to `[[0,0],[height,width]]`;
  helpers in `src/lib/coords.ts` (`sheetBounds`, `normToLatLng`, `latLngToNorm`) convert
  `norm → latlng` and back: `lat = (1 - y) * height`, `lng = x * width`. Screen/device pixel
  values are never persisted, so a sheet re-render at any zoom or DPI resolves the same pin.
- Pin coordinates are read from the `sheets[]` entry whose `sheetId` matches the active sheet
  (`src/lib/pins.ts`) — never `sheets[0]`, because tags can sit on several sheets.
- **Pin taps are resolved by the map, not by DOM hit boxes.** Markers keep
  `interactive: false` (panning is never blocked) and `map.on('click')` picks the nearest pin
  centre within 22 px (a 44 px target). PT-104 and PI-104 are ~20 px apart at full-sheet fit,
  so DOM hit boxes would let the top marker swallow taps. `.tag-pin` **must stay
  `position: absolute`** — overriding Leaflet's `.leaflet-marker-icon` with `relative` drops
  markers into normal flow and every pin after the first drifts +22 px.
- **Selection & clearance.** The selected pin is rebuilt as `.is-selected` (filled accent dot,
  label stays visible at fit); other pins' labels still follow the `data-pin-labels` declutter.
  When the docked card would cover the selected pin, `map.panBy([0, -delta], { animate: false })`
  nudges the map using the card's **layout height** (`offsetHeight`) — `getBoundingClientRect()`
  misreports it during the `sheet-in` translate.

### 2. Invert Sheet is CSS, scoped to the image layer only
- Toggle applies `filter: invert(1) hue-rotate(180deg)` **only** to the drawing image layer
  (`.leaflet-image-layer.sheet-image--inverted`, toggled on `imageOverlay.getElement()`) —
  never to pins, badges, or labels. The class survives sheet switches because the overlay-swap
  effect re-applies it from a ref.
- **Pin declutter:** `L.divIcon` pins are zero-size containers anchored on the latlng (dot
  centred on the anchor, label pill floating above it). `data-pin-labels="off|on"` on the map
  container hides labels below `fitZoom + 1.5` so clustered tags don't stack pills at
  full-sheet fit.
- **Zoom controls are non-animated** (`setZoom(..., { animate: false })`): Leaflet's
  `_tryAnimatedZoom` silently drops zoom requests while a zoom animation is in flight, which
  would lose fast thumb taps. `Fit` fits the sheet; `Reset` fits **and** turns Invert Sheet off.

### 3. Locked Pin/Edit mode (shipped in 1C)
- One explicit `PIN MODE: LOCKED ↔ UNLOCKED` **button** gates all map mutation. `pinModeUnlocked`
  lives in `App`, is never persisted, and auto-relocks on tab change, sheet change, opening
  Search and reload; unlocking closes the docked card and clears the armed pin + undo slot.
- Unlocked = **tap-to-reposition** (no Leaflet `draggable`): tap a pin → arm it (amber banner
  "Tap the new position for <TAG>"); tap the armed pin again → disarm; tap anywhere else → move
  (`latLngToNorm`, clamped 0–1, saved to `pinOverrides`); tap an empty spot with nothing armed
  → `CustomTagSheet` at that spot. Banner actions: `Cancel move`, `Undo last move`,
  `Reset <TAG> to default`.
- Overrides are applied at read time in `buildEffectiveTags` — `tags.json` is never written.
  `Reset pin to default` also lives in Tag Details → Sheets (`MOVED IN FIELD` chip).
- `data-pin-mode="unlocked"` + forced `data-pin-labels="on"` while unlocked; pins gain
  `.is-armed` / `.is-moved` / `.is-local` (square cyan dot + LOCAL micro-badge).
- **Do not compare pin pixels across lock/unlock** — the banner changes the map container height.
- The toolbar also carries the viewer-level **show inactive pins** icon toggle (off by default,
  persisted as `settings.includeInactivePins`); `pinsForSheet(tags, sheetId, { includeInactive })`
  drives it and inactive pins get the dashed muted `.is-inactive` style.

### 4. Static JSON vs IndexedDB split (shipped in 1C)
- **JSON (read-only):** `manifest.json`, `tags.json`, `interlocks.json`, `legend.json`.
- **IndexedDB — Dexie 4.4.7, db `ops-companion`, `version(1)`** — 7 stores: `settings`
  (key-value: `theme`, `includeInactivePins`), `recents` (cap 10), `pinned`,
  `pinOverrides` (PK `[tag+sheetId]` → normalized x/y), `fieldNotes`, `photos` (≤1280 px JPEG
  blob + ~320 px thumb + caption), `customTags` (`local: true`).
- **Browser key-value storage is never used** (~5 MB cap; `grep localStorage|sessionStorage`
  over `src/` + `index.html` must stay 0). Dexie 4 does not touch it either.
- Effective tag = base JSON record + `customTags` + `pinOverrides` merged at read time in
  `src/lib/effectiveTags.ts` (`buildEffectiveTags`), called **once** in `App.tsx`; the result
  feeds the search index, ASSETS, pins, card and details. `tags.json` is never written.
- `getDb()` is lazy and every `src/db/opsRepo.ts` call returns a `RepoResult` — an IndexedDB
  failure (quota, private mode, missing API) degrades to a notice, never a crash.
- Backup: one versioned JSON (`ops-companion-backup` v1) with photos as base64 data URLs;
  import validates + decodes to Blobs **before** a single `rw` transaction (merge | replace).

### 5. Search pipeline (shipped in 1B, no auto-jump)
- Query is split on **whitespace first**, then each token is normalized twice: `plain`
  (lowercase, separators stripped) and `id` (also strips a leading numeric unit prefix
  `^\d+(?=[a-z])`, so `100-PT-104` → `pt104` while a bare loop `104` stays `104`).
  `id` matches tag IDs / altTags / loops; `plain` matches line numbers, descriptions, service,
  keywords and interlocks — keeping pipe sizes inside line numbers distinct.
- Index (`buildSearchIndex`) is built once per tags array with those normalizations
  precomputed. Token-AND match, rank per token (exact tag → tag prefix → tag contains →
  altTag → tagPlain → loop → line → interlock → text), ties broken by pack order.
- Interlock IDs: letter tokens (`i1040`) fuzzy-match; bare numeric tokens must equal the whole
  interlock number, so `104` stays a loop query while `1040` finds the linked tags.
- Results render as a scrollable bottom list; row tap jumps + opens the card, the multi-sheet
  badge opens a sheet chooser. Nothing auto-jumps while typing.
- Default predicate: `status === "active"`; `inactive`/`dismantled` require an explicit toggle
  (off in both the search drawer and the ASSETS directory).

### 6. Overlay stack + Android Back handling (shipped in 1B, extended in 1C)
- `src/ui/useOverlayStack.ts` keeps `layers: Layer[]` with kinds `search | card | details |
  interlock | sheetChooser | legend | picker | settings | customTag | lightbox`; push order is
  close order (the photo **lightbox** is always last/topmost).
- `push` computes its depth from **`history.state.opsDepth`** (never a stale `layers.length`
  closure), so a push issued from a `popstate` follow-up (`dismissAll`, `closeTopThen`) lands on
  the right depth. `closeTopThen(then)` closes the top layer and runs `then` after `popstate`.
- The stack depth mirrors `history.state.opsDepth`. Pushes happen only in event handlers
  (`pushState({ opsDepth: n })`); the stack is popped **only** inside `popstate` by truncating
  to `event.state.opsDepth`. Every close (X, backdrop, Esc, Android Back) calls
  `history.back()`, so state can never desync (no double-tap, no accidental exit).
- `push` de-duplicates: the same layer on top is a no-op (tapping the search bar twice never
  stacks two drawers); `card → card` replaces in place at the same depth.
- `dismissAll(then?)` = `history.go(-depth)` with the follow-up (jump + card) run from the
  resulting `popstate`; `depth === 0` short-circuits so `history.go(0)` can never reload.
- Esc is handled once in `App` (`closeTop()`); `BottomSheet` only owns focus, and takes
  `topLayer` / `zIndex` / `variant` (`sheet | modal | search`) so stacked sheets paint and
  behave in order.
- Layout: render order = stack order with `z-index = 1000 + index * 10`. The compact card is
  rendered inside `.app-main` (which is `isolation: isolate`) so it can never cover TopBar or
  BottomNav; while the search drawer is on top, `AppShell` sets `data-top-layer="search"` to
  lift the top bar to `z-index: 1001` and the drawer keeps a top offset
  (`padding-top: calc(112px + safe-area)`) so the first result row is never hidden.

### 7. Two-tier PWA caching (Workbox via `vite-plugin-pwa`)
- **Precache (tier 1):** app shell (`index.html`, JS, CSS), icons, `unit-data/*.json` and any
  `models/*.glb`. `maximumFileSizeToCacheInBytes` was raised to **5 MiB** in 1A/1C and to
  **10 MiB** (`10 * 1024 * 1024`, 2026-12-28) so a large real-pack `tags.json` or `.glb`
  cannot silently break precaching.
  - Precache sources are kept **disjoint** to avoid duplicate manifest entries: our
    `workbox.globPatterns` = `**/*.{js,css,html,ico,svg,json,glb,woff2}` + `assets/*.png`;
    manifest icons come from the plugin's `includeManifestIcons` (on by default);
    `includeAssets: ['icons/apple-touch-icon.png']`; the plugin adds `manifest.webmanifest` and
    `registerSW.js` itself. Never add `icons/*.png` or `**/*.webmanifest` to `globPatterns`.
  - `build.assetsInlineLimit: 0` keeps Vite from inlining Leaflet's small CSS images as data
    URIs, so they emit as `dist/assets/*.png` and are matched (and precached) by `assets/*.png`.
- **Runtime cache-first (tier 2):** `/\/unit-data\/drawings\/.*\.png$/i` → `CacheFirst`, cache
  `drawings-v1`, `maxEntries: 100` (32 until 2026-12-28, for real packs of ~60 sheets),
  `cacheableResponse.statuses: [0, 200]`, plus
  `globIgnores: ['**/unit-data/drawings/**']` so large sheets can never enter precache.
  The Settings **"Download All Sheets Offline"** button (1C) warms this cache for every sheet in
  `manifest.json` (`src/lib/offlineSheets.ts`): sequential `fetch(..., { cache: 'no-store' })`,
  `res.ok` required per sheet, progress `n/total`, `Retry failed (n)`, and a brief poll
  (`countCachedSheetsSettled`) because Cache Storage can lag the service-worker response.
- `devOptions.enabled: false` — verify the service worker with `npm run preview`.

### 8. Three.js conventions (Phase 2)
- Y-up, **1 unit = 1 meter**; matches `manifest.coordinateSystem.model3d`.
- Equipment/decks are referenced by exact mesh name from `tags.json`
  (`location.meshName`, e.g. `C_101`, `DECK_03`, `V_002A`, `P_101A`, `P_101B`, `E_102`).
- `OrbitControls`, deck filtering by elevation, camera fly-to on `LOCATE IN 3D`,
  `Raycaster` pin placement only when the lock toggle is unlocked.
- **Disposal on unmount**: geometries, materials, textures, renderers, controls listeners —
  critical for Android WebView stability on Poco F3 / Realme C67.

### 9. Graceful degradation
- `3D` tab shows a placeholder in Phase 1 and whenever the `.glb` is absent.
- `PLOT` tab falls back to a placeholder when `manifest.sheets` contains no `type: "plot"` entry.
- Missing images/JSON surface a readable empty state, never a blank screen.

## Data Flow: Tag Lookup (shipped in 1B; IndexedDB joins in 1C)

```text
Top-bar input ──focus──▶ push('search')            ← real <input type="search">, focus stays in the bar
  → tokenizeQuery + searchTags(index, query, {category, includeInactive})
  → result row ──tap──▶ dismissAll(() => { jumpToSheet(sheet, {x,y,tag}); push('card') })
  → multi-sheet badge ──▶ push('sheetChooser') ──tap sheet──▶ dismissAll(jump + card)
  → card (docked in .app-main)
        ├─ "Also on <sheet>" ──▶ jumpToSheet(...)         (card stays open, depth unchanged)
        ├─ DETAILS →         ──▶ push('details')
        │     ├─ interlock   ──▶ push('interlock') → modal (trigger / voting / actions / OPEN SHEET)
        │     ├─ Sheets / off-page buttons ──▶ dismissAll(jump, x/y optional)
        │     └─ LOCATE IN 3D ──▶ PhaseNotice stub (meshName or "no 3D mesh")
        └─ LOCATE IN 3D      ──▶ PhaseNotice stub
  → ASSETS row ──tap──▶ push('details')              (no jump; Back returns to the directory)
  → pin tap on the map ──▶ nearest-pin hit test ──▶ push('card')  (card → card replaces in place)
```

Joined in 1C: effective tags = base JSON + `customTags` + `pinOverrides` (`buildEffectiveTags`
in `App.tsx`), recents recorded on every `openCard` / `openDetails`, pinned toggled from the
card / details star, `FieldNotesPhotos` (note + photo) inside Tag Details, and the lightbox
pushed as the topmost layer.

## 10. Local persistence (Dexie 4.4.7, shipped in 1C)

- `src/db/opsDb.ts` — `class OpsDatabase extends Dexie` with `this.version(1).stores({...})`
  (7 stores, see §4). Table instances are assigned by Dexie when `stores()` runs in the
  constructor; `getDb()` is lazy so a browser without `indexedDB` never throws at import.
- `src/db/opsRepo.ts` — the only place that touches Dexie: `loadSnapshot()` and typed CRUD,
  every call wrapped in try/catch returning `{ ok, value } | { ok: false, error }`
  (`describeDbError` maps Quota / MissingAPI / InvalidState / VersionError / Constraint /
  Blocked to actionable text). Multi-store writes (`deleteCustomTagCascade`, `applyBackup`,
  `clearAll`) run in one `rw` transaction.
- `src/db/OpsDataContext.tsx` — provider mounted **above** `ThemeProvider`; holds settings,
  recents, pinned, overrides, notes, customTags, photoCount; `updateSetting` is optimistic
  (theme flips even if storage fails) with a dirty-key guard so a late hydration cannot
  overwrite a choice made during boot; `refresh()` re-hydrates everything after import/clear.
- `src/theme/ThemeContext.tsx` is a pure view over `settings.theme` (night default; `index.html`
  still paints `#0B0F14`).
- Photos: `src/lib/photos.ts` (createImageBitmap → canvas → JPEG q0.75 ≤1280 px + thumb ≤320 px);
  thumbnails and the lightbox each own object URLs revoked on unmount/list change.
- Backup: `src/lib/backup.ts` — `parseBackup` validates + decodes every photo to a Blob before
  `applyBackup` opens its `rw` transaction; export revokes its blob URL after 5 s.

## Repository Layout

```text
/                       repo root
├── SPEC.md             authoritative product spec (v2)
├── .clinerules/        always-on rules + .clineignore guard hook
├── .clineignore        patterns Cline may not read (real plant docs, secrets, backups)
├── design/             mockup images (pid, search, details, 3d, assets) as .jpeg
├── index.html          dark cold-boot shell (#0B0F14 inline style, data-theme="night")
├── vite.config.ts      react() + VitePWA two-tier config + assetsInlineLimit: 0
├── tsconfig*.json      app + node project references (TS 7)
├── public/
│   ├── icons/          locally generated PWA icons (scripts/make_icons.py)
│   └── unit-data/      synthetic data pack (JSON + drawings + empty models/)
├── scripts/
│   ├── demo.py         generators for the synthetic pack (never shipped)
│   ├── make_icons.py   Pillow-generated PWA icons (zero downloads)
│   ├── check-no-external-urls.mjs   exact-allowlist zero-CDN gate
│   ├── 01-setup-env.sh .. 07-deploy-phone.sh   real-pack toolchain (local, plant-data-free)
│   ├── pack-wizard.sh  interactive menu for steps 1-9
│   └── lib/common.sh   shared Bash helpers (path sanitize, vite cap parsing)
├── docs/REAL-DATA-RUNBOOK.md  1-page operator cheat sheet for the real-pack pipeline
├── src/                React + TS app (see phase-1a.md / phase-1b.md for the file maps)
└── memory-bank/        this documentation (phase-1a.md, phase-1b.md = per-phase logs)
```

Still to create (Phase 2): `public/unit-data/models/unit-dummy.glb`.

## Ownership Boundaries (what may live where)

- `public/unit-data/` is the **only** place drawings, models, and JSON data live.
- Real plant data (`*.pdf`, `*.xlsb`, `*.xlsx`, `*.dwg`, `*.nwd`, `*.nwf`,
  `public/real-unit-data/`, `unit10-private/`, `backups/`) is excluded via both `.gitignore`
  and `.clineignore`; the PreToolUse hook blocks any tool access matching `.clineignore`.
- `memory-bank/` documents architecture, schemas, and synthetic fixtures only — never real
  tag data or proprietary drawings.
