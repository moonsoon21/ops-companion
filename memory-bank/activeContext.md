# Active Context — Ops Companion

_Updated: 2026-12-26 (Phase 1A complete)_

## Current Focus

**Phase 1A is built, verified and documented.** The app is a scaffolded Vite 8 + React 19 +
TypeScript 7 PWA with a two-tier Workbox cache, true-dark default shell, 4-tab bottom nav, and a
single Leaflet `L.CRS.Simple` viewer for P&ID + PLOT with read-only active tag pins, zoom/fit/
reset, Invert Sheet, grouped Sheet Picker, Legend/Line Decoder, and 3D/ASSETS placeholders.
Next up: **Phase 1B** (fuzzy search, equipment card, interlocks, locked pin/edit mode,
sheet jumps, ASSETS directory).

## Recent Changes (this session)

- Scaffolded the project by hand (no interactive `npm create`): `package.json`, `vite.config.ts`,
  `tsconfig.json` + `tsconfig.app.json` + `tsconfig.node.json`, `index.html`, `src/`.
- Installed the locked stack only: react 19.3.1, leaflet 1.9.4, lucide-react 1.96.0,
  vite 8.4.6, @vitejs/plugin-react 6.4.0, vite-plugin-pwa 2.0.0, typescript 7.1.2, @types/*.
- Built the shell: `TopBar` (unit badge, online dot, Day/Night toggle, Settings stub, search stub,
  `BookOpen` Legend/Line Decoder button), `BottomNav` (P&ID · 3D · PLOT · ASSETS), theme tokens.
- Built the viewer: `DrawingTab` + `DrawingViewer` (single map, one active `L.imageOverlay` at a
  time), `ViewerControls`, `InvertToggle`, `SheetPickerSheet`, `LegendSheet`,
  `SettingsStubSheet`, `ThreeDPlaceholder`, `AssetsPlaceholder`.
- Generated local PWA icons with `scripts/make_icons.py` (Pillow, zero downloads).
- Added `scripts/check-no-external-urls.mjs` (`npm run verify:urls`) with an **exact-string**
  allowlist (7 pinned URLs, all namespaces/third-party message text — no domain wildcards).
- Updated `SPEC.md` + memory bank to `.jpeg` mockup filenames and `scripts/demo.py`.

## Decisions Made (confirmed by the user)

- **IndexedDB: Dexie**, adopted in Phase 1C (not installed yet).
- **Styling: hand-written CSS custom properties**, no Tailwind.
- **Node via nvm** (`v26.15.1`, npm `11.21.3`).
- **`demo.py` lives in `scripts/`**, never shipped in `dist/`.
- **`tags.json` schema stays as-is for 1A**; optional v2 fields (`verificationStatus`,
  `parentTag`, `quickChecks`, `typicalRefs`, `section`) modelled as optional/absent-safe.
- **`design/mockup-*.jpeg` is the layout source of truth** (`.png` references corrected).
- **Missing `models/unit-dummy.glb` is expected**: never precached, never fetched; the 3D tab
  states the expected model and stays a placeholder.
- Theme toggle is **session-only** in 1A (no `localStorage`); persistence moves into the Dexie
  `settings` table in 1C. Dark is always the cold-boot default.
- `PIN MODE: LOCKED` badge is **static and non-interactive** (`aria-disabled`, `cursor: default`);
  the real lock toggle is 1B.
- Search bar is a **visual stub** (`aria-disabled`); the mockup's sliders slot became the Legend
  / Line Decoder button (`BookOpen`) instead of a dead control. Mic icon dropped (not in spec).
- Android Back overlay stack deferred to 1B/1C (only sheets/legend/stub modals exist in 1A).
- **Pin declutter** (added during verification): labels hide below `fitZoom + 1.5` because
  clustered pins (PT-104/PI-104, P-101A/B) stacked pills at full-sheet fit.
- **Zoom buttons are non-animated** (`setZoom(..., {animate:false})`) because Leaflet's
  `_tryAnimatedZoom` drops zoom requests while a zoom animation is running (lost fast taps).
- **Reset** = fit the sheet **and** turn Invert Sheet off; **Fit** = fit only.

## Next Concrete Steps (Phase 1B)

1. `normalize()` search index + fuzzy search drawer over `tag`, `altTags`, `loop`, `lineNumber`,
   `description`, `service`, `interlocks`, bilingual `keywords`; default `status === "active"`,
   visible inactive/dismantled toggle; result list never auto-jumps.
2. 3-Second Equipment Card bottom sheet (copy tag, status/verification badges, fail action,
   hazards, ranges + `LL/L/H/HH` with `"HOLD"` handling, isolation/LOTO, linked interlocks,
   sheet jump, `sourceRev` + safety footer).
3. Interlock sheet from `interlocks.json` (Cause → Voting → Actions).
4. Off-page jump navigation + multi-sheet picker per tag.
5. Locked Pin/Edit mode: unlock toggle, drop/move pins (normalized coords), Undo Last Move,
   Copy Coords, mark `field-verified` / `modified-in-field`.
6. ASSETS directory grouped by `location.area` with filter chips; Recent & Pinned strip.
7. Android Back overlay stack (`history.pushState`) in the required order.

## Working Notes for the Next Session

- Read all six `memory-bank/` files first; `phase-1a.md` has the file map and verification log.
- Never touch `.clineignore`-matched paths (PreToolUse hook blocks them).
- Sheets are 4000×2800 in `manifest.json`; bounds always derive from `sheet.width/height`.
- `manifest.sheets[].type` (`pid` | `plot`) is the only selector distinguishing P&ID vs PLOT.
- `PIN MODE: LOCKED` badge and the search stub are the only intentional non-interactive controls.
- Keep precache sources disjoint (icons come from `includeManifestIcons`, apple-touch-icon from
  `includeAssets`) — see `systemPatterns.md` §7 before touching `vite.config.ts`.
