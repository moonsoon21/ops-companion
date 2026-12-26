# Phase 1A — Shell + 2D Viewer (implementation & verification log)

_Completed: 2026-12-26_

## Scope shipped

Offline-first Android PWA shell (393–412px portrait) + single Leaflet `L.CRS.Simple` drawing
viewer for P&ID and PLOT, true-dark default, two-tier Workbox caching, grouped Sheet Picker,
Legend / Line Decoder, read-only active pins, 3D/ASSETS placeholders.

## File map

```text
index.html                    dark cold-boot shell (inline #0B0F14, data-theme="night")
vite.config.ts                react() + VitePWA two-tier config + build.assetsInlineLimit: 0
tsconfig.json / .app / .node  TS 7 project references
src/main.tsx                  React root; imports leaflet.css + tokens/base/viewer css
src/App.tsx                   providers + Shell (tabs, sheetByType, overlay state)
src/types/unitData.ts         Manifest/Sheet/TagRecord/Interlock/Legend (+ optional v2 fields)
src/data/unitDataUrl.ts       BASE_URL-aware URL builder for unit-data/*
src/data/loadUnitData.ts      parallel fetch + shape guards + readable errors
src/data/UnitDataContext.tsx  loading | ready | error + reload()
src/theme/ThemeContext.tsx    night (default) / day, flips data-theme + theme-color meta
src/lib/coords.ts             sheetBounds / normToLatLng / latLngToNorm
src/lib/pins.ts               activePinsForSheet (status === "active", matching sheetId)
src/lib/sheets.ts             sheetsOfType / sheetPickerLabel / groupSheets / filterSheets
src/components/common/        BottomSheet, EmptyState
src/components/shell/         AppShell, TopBar, BottomNav, useOnlineStatus
src/components/viewer/        DrawingTab, DrawingViewer, ViewerControls, InvertToggle,
                              SheetPickerSheet, LegendSheet, SettingsStubSheet, pinIcon
src/components/tabs/          ThreeDPlaceholder, AssetsPlaceholder
src/styles/                   tokens.css, base.css, viewer.css
scripts/make_icons.py         Pillow-generated PWA icons → public/icons/*.png
scripts/check-no-external-urls.mjs   exact-allowlist zero-CDN gate (`npm run verify:urls`)
```

## Component / state contracts

- **Tabs:** `TabId = 'pid' | 'three-d' | 'plot' | 'assets'`. `pid` and `plot` render the *same*
  `DrawingTab` element (stable key), so the Leaflet map and its single active overlay survive
  P&ID↔PLOT switches; it unmounts on 3D/ASSETS and re-fits on return.
- **Sheet selection:** `sheetByType: Record<'pid'|'plot', string|null>` in `App`; resolves to
  the remembered sheet or the first sheet of that type; `null` (no sheets of that type) renders
  an `EmptyState` placeholder.
- **Overlays:** `OverlayId = 'picker' | 'legend' | 'settings' | null` rendered by `App`
  (`BottomSheet` closes on Esc/backdrop, focuses its close button). Android Back handling is
  intentionally not wired yet (Phase 1B stack).
- **Viewer effects (DrawingViewer):**
  1. map lifecycle (`L.map` + `L.layerGroup` pins + `ResizeObserver` → `invalidateSize`, full
     `map.remove()` on unmount);
  2. overlay swap keyed on `sheet` — removes the previous `L.imageOverlay`, adds the new one,
     `fitBounds`, sets min/max zoom, applies invert class, wires `load`/`error` (identity-guarded);
  3. pins keyed on `[sheet, tags]` (active-only, x/y from the matching `sheets[]` entry);
  4. invert class sync on `[invertSheet, sheet]`.
  - Image status is derived as `imageEvent.sheetId === sheet.id ? status : 'loading'`, so a sheet
    change is immediately "loading" — a previous sheet's error banner can never linger.
- **Pin markup:** `L.divIcon({ className: 'tag-pin', iconSize: [0,0], iconAnchor: [0,0] })` — the
  dot is centred on the anchor via CSS offsets, the label pill floats above; `interactive:false`
  + `pointer-events:none` so panning is never blocked.
- **Pin label declutter:** `data-pin-labels="on|off"` on the map container; labels hidden below
  `fitZoom + 1.5` (clustered pins would stack pills at full-sheet fit).
- **Controls:** `setZoom(±0.5, {animate:false})` (rapid thumb taps are not dropped), `Fit` =
  `fitBounds`, `Reset` = `fitBounds` + Invert Sheet off. Zoom bounds: `[fitZoom - 1.5, max(fitZoom + 3.5, 0.5)]`,
  `maxBounds = bounds.pad(0.15)`, `zoomSnap 0.25`, `zoomDelta 0.5`.
- **Coordinates:** `lat = (1 - y) * height`, `lng = x * width` (top-left origin JSON → y-up CRS).
- **Invert Sheet:** `.leaflet-image-layer.sheet-image--inverted { filter: invert(1) hue-rotate(180deg) }`
  toggled on `imageOverlay.getElement()` only.

## Workbox / PWA configuration (disjoint precache sources)

| Source | Adds |
|---|---|
| `workbox.globPatterns` `**/*.{js,css,html,ico,svg,json,glb,woff2}` | shell JS/CSS, `index.html`, `registerSW.js`, `unit-data/*.json`, any `models/*.glb` |
| `workbox.globPatterns` `assets/*.png` | Vite-emitted images (Leaflet layer/marker PNGs, kept as files by `assetsInlineLimit: 0`) |
| plugin `includeManifestIcons` (default true) | `icons/icon-192.png`, `icon-512.png`, `icon-maskable-512.png` |
| `includeAssets: ['icons/apple-touch-icon.png']` | `icons/apple-touch-icon.png` |
| plugin | `manifest.webmanifest` |

- `globIgnores: ['**/unit-data/drawings/**']`; runtime route
  `/\/unit-data\/drawings\/.*\.png$/i` → `CacheFirst` (`drawings-v1`, `maxEntries 32`,
  `CacheableResponsePlugin` `[0, 200]`); `maximumFileSizeToCacheInBytes = 5 MiB`;
  `navigateFallback: '/index.html'`; `registerType: 'autoUpdate'`; `injectRegister: 'auto'`;
  `devOptions.enabled: false`.
- **Never** add `icons/*.png` or `**/*.webmanifest` to `globPatterns` — the plugin injects them
  and Workbox does *not* dedupe (observed as duplicate entries before this split).

## Verification log (2026-12-26)

### 1. Build

```text
> tsc -b && vite build
vite v8.4.6 building client environment for production...
✓ 2270 modules transformed.
dist/registerSW.js                      0.13 kB
dist/manifest.webmanifest               0.51 kB
dist/assets/layers-BWBAp2CZ.png         0.69 kB
dist/index.html                         1.03 kB │ gzip: 0.55 kB
dist/assets/layers-2x-Bpkbi35X.png      1.25 kB
dist/assets/marker-icon-hN30_KVU.png    1.46 kB
dist/assets/index-<hash>.css           22.10 kB │ gzip: 5.32 kB
dist/assets/index-<hash>.js           394.50 kB │ gzip: 120.95 kB
✓ built in 261ms
PWA v2.0.0 · generateSW · precache 16 entries (432.83 KiB) · dist/sw.js + dist/workbox-*.js
```

Build exits 0 with **no warnings** (the earlier `assets/*.png matched nothing` warning was fixed
by `build.assetsInlineLimit: 0`). `dist/` contains no `demo.py`.

### 2. `dist/sw.js` audit (16 precache entries)

```text
registerSW.js, index.html, unit-data/{tags,manifest,legend,interlocks}.json,
assets/index-<hash>.js, assets/index-<hash>.css,
assets/marker-icon-*.png, assets/layers-*.png, assets/layers-2x-*.png,
icons/apple-touch-icon.png, icons/icon-192.png, icons/icon-512.png, icons/icon-maskable-512.png,
manifest.webmanifest
DUPLICATES: none · DRAWINGS IN PRECACHE: 0 · EMITTED ASSETS NOT PRECACHED: none
RUNTIME ROUTE: registerRoute(/\/unit-data\/drawings\/.*\.png$/i, new CacheFirst({cacheName:"drawings-v1",
  plugins:[ExpirationPlugin({maxEntries:32}), CacheableResponsePlugin({statuses:[0,200]})]}), "GET")
NAVIGATION FALLBACK: NavigationRoute(createHandlerBoundToURL("/index.html"))
```

### 3. Zero-external-URL gate (`npm run verify:urls`)

```text
verify:urls — scanned 41 files (index.html, src, dist)
allowed (26 matches, 7 pinned URL strings):
  https://react.dev/errors/ ×2        (React prod error-message prefix — text only)
  http://www.w3.org/2000/svg ×9       (SVG namespace)
  http://www.w3.org/1998/Math/MathML ×3, http://www.w3.org/XML/1998/namespace ×3 (XML namespaces)
  http://www.w3.org/1999/xlink ×7     (XLink namespace)
  https://leafletjs.com ×1            (Leaflet attribution href, dead code — attributionControl off)
  https://bit.ly/wb-precache ×1       (Workbox console.warn text)
OK — no external http(s) URLs outside the exact allowlist.  (exit 0)
```

Any new URL string fails the gate with exit 1; only exact URL strings can be pinned (no domains).

### 4. Headless viewport probe (Firefox 162, `npm run preview` via a throw-away same-origin proxy)

| Check | 393×852 | 412×915 |
|---|---|---|
| `documentElement.scrollWidth / clientWidth` | 393 / 393 | 412 / 412 |
| `body.scrollWidth` | 393 | 412 |
| Elements crossing the viewport (excluding Leaflet panes) | 0 | 0 |
| Top bar height / viewer / bottom nav | 111 / 570 / y793 h59 (bottom 852) | 111 / 633 / y856 h59 (bottom 915) |
| Pins on SYN-PID-001 | 6 — PT-104, PV-104, PI-104, C-101, PSV-101, TI-105 | same |
| Image layers in DOM | 1 (`/unit-data/drawings/SYN-PID-001.png`) | 1 |
| Labels at fit / after 4 zoom-in clicks | `off` (display none) / `on` (block) | `off` |

State checks:

- PLOT tab → `SYN-PLOT-001: Schematic Block Layout`, 4 pins: `C-101, V-102, P-101A, P-101B`.
- Sheet Picker sheet → title "Sheet Picker", group "P&ID Sheets (2)", active `SYN-PID-001`
  checked, filter input present, 1 overlay.
- Legend sheet → title "Legend / Line Decoder", fluids / insulation / ISA prefix rows from
  `legend.json`.
- Invert Sheet → `imageInverted: true`, pin `computedStyle.filter: 'none'` (pins untouched).
- Reset (after invert + 4 zoom steps) → `imageInverted: false`, labels back to `off` (fit).
- Day toggle → `data-theme="day"`, no overflow.
- 3D tab → placeholder naming `unit-data/models/unit-dummy.glb` + `status: placeholder`, no
  network request for the model, no errors.
- ASSETS tab → placeholder reporting 15 tags, 13 active / 1 inactive / 1 dismantled, 8 areas.

### 5. Not covered here

- Real Android Chrome install over `localhost` / `adb reverse` and the Airplane-Mode run remain
  on the device checklist (see `techContext.md` → Android test procedure).
- The probe harness lived in `/tmp` only (not committed); no test runner was added to the repo.
