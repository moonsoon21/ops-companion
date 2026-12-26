# System Patterns — Ops Companion

> Status note: this file describes the **target** architecture agreed in `SPEC.md` and
> `.clinerules/`. No application source exists yet (see `progress.md`). Update this file as the
> code lands and real paths appear.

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
  helpers convert `norm → latlng` and back. Screen/device pixel values are never persisted,
  so a sheet re-render at any zoom or DPI resolves the same pin.

### 2. Invert Sheet is CSS, scoped to the image layer only
- Toggle applies `filter: invert(1) hue-rotate(180deg)` **only** to the drawing image layer
  inside the Leaflet pane — never to pins, badges, or labels.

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
- **Precache:** app shell, local fonts, icons, JSON files, `models/*.glb`.
  `maximumFileSizeToCacheInBytes` raised above the largest precached file.
- **Runtime cache-first:** `drawings/*.png` (large; opt-in), plus a Settings button
  "Download All Sheets Offline" that warms the runtime cache for every sheet in `manifest.json`.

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
/                       repo root (currently docs + data only)
├── SPEC.md             authoritative product spec (v2)
├── .clinerules/        always-on rules + .clineignore guard hook
├── .clineignore        patterns Cline may not read (real plant docs, secrets, backups)
├── design/             mockup images (pid, search, details, 3d, assets) as .jpeg
├── public/unit-data/   synthetic data pack + demo.py generator
└── memory-bank/        this documentation
```

Planned (not yet created): `src/`, `index.html`, `vite.config.ts`, `package.json`,
`tsconfig.json`, `public/unit-data/models/*.glb`.

## Ownership Boundaries (what may live where)

- `public/unit-data/` is the **only** place drawings, models, and JSON data live.
- Real plant data (`*.pdf`, `*.xlsb`, `*.xlsx`, `*.dwg`, `*.nwd`, `*.nwf`,
  `public/real-unit-data/`, `unit10-private/`, `backups/`) is excluded via both `.gitignore`
  and `.clineignore`; the PreToolUse hook blocks any tool access matching `.clineignore`.
- `memory-bank/` documents architecture, schemas, and synthetic fixtures only — never real
  tag data or proprietary drawings.
