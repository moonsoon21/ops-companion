# System Patterns — Ops Companion

> Status note: the **Phase 1A** scaffold now exists (`index.html`, `vite.config.ts`, `src/`,
> `scripts/`). Sections 1, 2, 7 and 9 below describe shipped code; sections 3–6, 8 are still
> target patterns for Phases 1B/1C/2. See `phase-1a.md` for the concrete file map and
> verification log.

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

### 3. Locked Pin/Edit mode
- One explicit `Locked → Unlocked` toggle gates all map mutation (drop/move pin, create custom
  tag, mark verification). Unlocked mode exposes `Undo Last Move` and `Copy Coords`.

### 4. Static JSON vs IndexedDB split
- **JSON (read-only):** `manifest.json`, `tags.json`, `interlocks.json`, `legend.json`.
- **IndexedDB (user data, `Dexie` or `idb`):** field notes, compressed photos (~1200px WebP/JPEG),
  `customTags`, pin overrides (moved coords), `verificationStatus` overrides, watch-list,
  recents. **`localStorage` is never used for user data** (~5 MB cap).
- Effective tag = base JSON record merged with any IndexedDB override at read time.

### 5. Search pipeline (no auto-jump)
- `normalize(q)`: lowercase → strip spaces/hyphens/slashes → strip leading unit prefixes
  (`100-`, `10-`, …) → the same normalization is precomputed for `tag`, `altTags`, `loop`.
- Fields searched: `tag`, `altTags`, `loop`, `lineNumber`, `description`, `service`,
  `interlocks`, `keywords` (bilingual EN/FR).
- Results render as a scrollable bottom list; selection (never hover/auto) drives navigation.
- Default predicate: `status === "active"`; `inactive`/`dismantled` require an explicit toggle.

### 6. Overlay stack + Android Back handling
- A single ordered UI stack drives overlays: Search Drawer → Equipment Card → Interlock Sheet
  → Lightbox. Each open pushes a `history.pushState` entry; `popstate` closes the topmost
  overlay first and only exits the app when the stack is empty.

### 7. Two-tier PWA caching (Workbox via `vite-plugin-pwa`)
- **Precache (tier 1):** app shell (`index.html`, JS, CSS), icons, `unit-data/*.json` and any
  `models/*.glb`. `maximumFileSizeToCacheInBytes` is raised to **5 MiB** (well above the largest
  precached file; revisit if a `.glb` grows).
  - Precache sources are kept **disjoint** to avoid duplicate manifest entries: our
    `workbox.globPatterns` = `**/*.{js,css,html,ico,svg,json,glb,woff2}` + `assets/*.png`;
    manifest icons come from the plugin's `includeManifestIcons` (on by default);
    `includeAssets: ['icons/apple-touch-icon.png']`; the plugin adds `manifest.webmanifest` and
    `registerSW.js` itself. Never add `icons/*.png` or `**/*.webmanifest` to `globPatterns`.
  - `build.assetsInlineLimit: 0` keeps Vite from inlining Leaflet's small CSS images as data
    URIs, so they emit as `dist/assets/*.png` and are matched (and precached) by `assets/*.png`.
- **Runtime cache-first (tier 2):** `/\/unit-data\/drawings\/.*\.png$/i` → `CacheFirst`, cache
  `drawings-v1`, `maxEntries: 32`, `cacheableResponse.statuses: [0, 200]`, plus
  `globIgnores: ['**/unit-data/drawings/**']` so large sheets can never enter precache.
  A Settings "Download All Sheets Offline" button (Phase 1C) warms this cache for every sheet in
  `manifest.json`.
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

## Data Flow: Tag Lookup (target)

```text
Search input
  → normalize()  ──▶ index query (active-only unless toggled)
  → result list ──tap──▶ openEquipmentCard(tag)
        ├─ load base tag + IndexedDB overrides (notes/photos/pins/verification)
        ├─ interlock chips ──▶ Interlock Sheet (interlocks.json: trigger → voting → actions)
        ├─ off-page badge ──▶ setActiveSheet(sheetId) + center on [x, y]
        ├─ LOCATE IN 3D    ──▶ Phase 2 viewer fly-to (location.meshName / coords3d)
        ├─ sheet jump      ──▶ setActiveSheet() + center pin
        └─ Add Field Note  ──▶ IndexedDB write (note / compressed photo)
```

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
│   └── check-no-external-urls.mjs   exact-allowlist zero-CDN gate
├── src/                React + TS app (see phase-1a.md for the file map)
└── memory-bank/        this documentation
```

Still to create (Phase 2): `public/unit-data/models/unit-dummy.glb`.

## Ownership Boundaries (what may live where)

- `public/unit-data/` is the **only** place drawings, models, and JSON data live.
- Real plant data (`*.pdf`, `*.xlsb`, `*.xlsx`, `*.dwg`, `*.nwd`, `*.nwf`,
  `public/real-unit-data/`, `unit10-private/`, `backups/`) is excluded via both `.gitignore`
  and `.clineignore`; the PreToolUse hook blocks any tool access matching `.clineignore`.
- `memory-bank/` documents architecture, schemas, and synthetic fixtures only — never real
  tag data or proprietary drawings.
