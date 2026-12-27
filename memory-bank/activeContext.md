# Active Context — Ops Companion

_Updated: 2026-12-27 (Phase 1B complete)_

## Current Focus

**Phase 1B is built, verified and documented.** On top of the Phase 1A shell + 2D viewer the app
now has: a real prefix-insensitive fuzzy search drawer (wired to the top-bar input), interactive
pins with the compact 3-second card, the full-screen Tag Details screen, the Interlock detail
modal, the area-grouped ASSETS directory, a viewer "show inactive pins" toggle, and an
Android-Back overlay stack that stays in sync with `history.pushState`.

Next up: **Phase 1C** (Dexie/IndexedDB: notes, photos, custom tags, pin overrides, watchlist,
recents, settings persistence; offline sheet download; backup export/import; the real
Pin/Edit unlock).

## Recent Changes (Phase 1B)

- `src/lib/`: `search.ts` (normalize/tokenize/index/score/highlight), `catalog.ts`,
  `alarms.ts`, `lineSpec.ts`, `interlocks.ts`, `tags.ts`, `clipboard.ts`; `pins.ts` gained
  `pinsForSheet({ includeInactive })`; `sheets.ts` gained `sheetById` / `sheetTabFor`.
- `src/ui/useOverlayStack.ts`: 8-layer stack (`search | card | details | interlock |
  sheetChooser | legend | picker | settings`) whose depth mirrors `history.state.opsDepth`;
  every close goes through `history.back()`; `dismissAll(then)` runs its follow-up from
  `popstate` and never calls `history.go(0)`.
- `src/components/search/`: `SearchDrawer`, `SearchResultRow` (match highlight, copy,
  `VIEW ON <sheet>` / `SHEETS (n) →`), `SheetChooserSheet`, `Highlight`.
- `src/components/tags/`: `TagBits` (CopyButton/StatusPill/HazardChip/FailActionBadge/TypeChip),
  `AlarmRangeBar`, `LineSpecChips`, `InterlockCard`, `TagCardSheet`, `TagDetailsScreen`,
  `InterlockModal`, `PhaseNotice` (stubbed `LOCATE IN 3D`).
- `src/components/assets/`: `AssetsDirectory` + `AssetRow` replacing `AssetsPlaceholder`
  (deleted).
- Viewer: nearest-pin 44 px hit test in `DrawingViewer`, selection/inactive pin styles in
  `pinIcon.ts` + `viewer.css`, focus-request handling with an applied-nonce callback, and a
  non-animated `panBy` that keeps the selected pin clear of the docked card.
- `TopBar`: the search stub became a real `<input type="search">` with focus/blur tied to the
  search layer; `AppShell` lifts the top bar (`z-index: 1001`) while search is on top.
- New stylesheets `search.css`, `tags.css`, `assets.css`; `base.css` gained
  `.app-main { isolation: isolate }`, filter chips, toggle switch and sheet variants.
- `types/unitData.ts`: `location.meshName` / `location.coords3d` are now nullable (matching the
  pack); `OverlayId` removed; `types/ui.ts` holds `FocusRequest`.

## Decisions Made (confirmed by the user)

- Confirmed in the 1B kickoff: row tap = jump + card; multi-sheet badge opens a sheet chooser;
  card docks above the bottom nav with no scrim; pin taps use a 44 px nearest-pin map hit test;
  chip counts are dataset-wide while the list respects the toggle; `fieldNotes` renders
  read-only above the Phase 1C placeholder.
- **IndexedDB: Dexie**, adopted in Phase 1C (not installed yet).
- **Styling: hand-written CSS custom properties**, no Tailwind.
- **Node via nvm** (`v26.15.1`, npm `11.21.3`); `demo.py` stays in `scripts/`.
- **`design/mockup-*.jpeg` is the layout source of truth.**
- Missing `models/unit-dummy.glb` is expected: never precached, never fetched.
- Theme toggle and viewer toggles are **session-only** (no browser key-value storage anywhere in
  `src/`); persistence moves into the Dexie `settings` table in 1C.
- `PIN MODE: LOCKED` remains a **static non-interactive badge** until 1C (pin moves need Dexie).
- Recents & Pinned is announced as Phase 1C inside the search drawer — no fake strip.
- **Interlock matching rule:** letter tokens (`i1040`) fuzzy-match the ID; bare numeric tokens
  must equal the whole interlock number (`104` → only the loop-104 tags; `1040` → linked tags).
- **Pins stay `interactive: false`**; taps are resolved by the map-level nearest-pin test, so
  overlapping pins (PT-104 / PI-104 at fit zoom) never steal each other's taps. Pins are
  therefore not in the keyboard tab order — search and ASSETS are the accessible routes.
- **Known trade-off:** pins behind the docked card need the card closed or the sheet panned;
  only the selected pin is auto-panned clear.

## Next Concrete Steps (Phase 1C)

1. Dexie schema: `notes`, `photos`, `customTags`, `pinOverrides`, `watchlist`, `recents`,
   `settings`; effective tag = base JSON + overrides at read time.
2. Field Notes & Photos on Tag Details (replace the placeholder), ~1200 px WebP/JPEG
   compression, pinch-zoom lightbox, delete confirmation.
3. Real Pin/Edit unlock: move/drop pins (normalized coords), Undo Last Move, Copy Coords,
   create custom tags, mark `field-verified` / `modified-in-field`; PIN MODE badge becomes the
   toggle.
4. Recents & Pinned strip (last 5 viewed + watch-list) fed from Dexie.
5. Settings: "Download All Sheets Offline" (warms `drawings-v1`), JSON/ZIP backup export/import,
   theme persistence.
6. Read-only LOTO/isolation row + related tags (`parentTag` children) if still wanted on the card.

## Working Notes for the Next Session

- Read all six `memory-bank/` files first; `phase-1b.md` holds the contracts + verification log
  (including the two Leaflet gotchas found during 1B), `phase-1a.md` the 1A baseline.
- Never touch `.clineignore`-matched paths (PreToolUse hook blocks them).
- Sheets are 4000×2800; bounds derive from `sheet.width/height`; `sheet.type` selects P&ID/PLOT.
- Keep `.tag-pin { position: absolute }` — `relative` drops markers into normal flow.
- Overlay stack: only mutate history in event handlers, never in effects; closes must go through
  `history.back()` so `opsDepth` stays truthful.
- Keep precache sources disjoint (`systemPatterns.md` §7) before touching `vite.config.ts`.

