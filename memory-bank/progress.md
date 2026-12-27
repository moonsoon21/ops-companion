# Progress — Ops Companion

_Last updated: 2026-12-27 (Phase 1B complete)_

## Overall Status

**Phase 1A and Phase 1B shipped and verified.** The PWA shell, 2D viewer, fuzzy search,
compact card, Tag Details, interlock modal, ASSETS directory and the Android-Back overlay
stack all build cleanly (`npm run build`, 16 precache entries), pass the zero-external-URL
gate, contain zero `localStorage`/`sessionStorage` usage, and pass 16 headless-Firefox
scenarios at 393×852 and 412×915 with zero horizontal overflow. Next: **Phase 1C** (Dexie).

## What Works (verified in Phase 1B)

| Item | State |
|---|---|
| Fuzzy search over tag/altTags/loop/line/description/service/keywords/interlocks | ✅ `104` → `PT-104, PV-104, PI-104`; `100-pt-104` and `pt 104` → `PT-104`; multi-word tokens AND-ed |
| Search drawer wired to the top-bar input | ✅ real `<input type="search">`, auto-focus, blur + query reset on close/back, no duplicate layer |
| Category chips + inactive/dismantled toggle (off by default) | ✅ `ALL 15 / EQUIPMENT 6 / INSTRUMENTS 4 / VALVES 3 / PSVs 1 / INTERLOCKS 1`; `C-901`/`P-009A` hidden until toggled |
| Multi-sheet badge + 1-tap sheet jump | ✅ `PV-104` `SHEETS (2)` → chooser → `SYN-PID-002`, `pinLabelsMode: on`, pin selected, card open |
| Interactive pins (44 px nearest-pin hit test) | ✅ all 6 `SYN-PID-001` pins open their own card; overlapping pins never steal taps |
| Compact 3-second card | ✅ tag + copy (`Copied`), loop, status, description, fail badge, Normal/Alarms/Interlock grid, location line, `Also on …` chips, stubbed `LOCATE IN 3D`, `DETAILS →` |
| Full-screen Tag Details | ✅ operating range + LL/L/NORMAL/H/HH boxes, line-spec decoding chips from `legend.json`, linked interlocks, physical location, sheets, off-page links, safety footer |
| `"HOLD"` / missing setpoints | ✅ `TI-105` → `H: HOLD`, `HH: HOLD`; missing values render `—`; no `NaN` anywhere |
| Interlock detail modal | ✅ trigger / voting / actions / source sheet + `OPEN SHEET`; missing IDs reported |
| ASSETS directory | ✅ area-grouped, inline filter, chips, `13 Active · 2 Inactive`, off-by-default inactive toggle; `P-009A` opens safely with `NO SHEET PINNED` |
| Viewer inactive-pin toggle | ✅ off by default; `C-901` appears on PLOT as a dashed muted pin |
| `PIN MODE: LOCKED` | ✅ still a static, non-interactive `<span aria-disabled="true">` (real lock is 1C) |
| Android Back / `history.pushState` overlay stack | ✅ LIFO: interlock → details → card → search; X keeps history in sync (`opsDepth 0`, no double-tap) |
| Image-only Invert Sheet | ✅ image `invert(1) hue-rotate(180deg)`, pins `filter: none` |
| Two-tier Workbox caching | ✅ 16 precache entries, no duplicates, 0 drawings, no uncached emitted assets |
| Zero-external-URL gate | ✅ exit 0, 7 exact pinned URL strings |
| Viewport checks (393×852, 412×915) | ✅ `scrollWidth === clientWidth`, zero overflowing elements across every overlay |

Phase 1A items (shell, 4-tab nav, Leaflet viewer, zoom/fit/reset, sheet picker, legend, 3D
placeholder, local icons) remain green — see `phase-1a.md`.

## What's Left to Build

### Phase 1C — persistence & offline controls
- [ ] Dexie IndexedDB schema: notes, photos, customTags, pin overrides, watchlist, recents,
      settings (theme persistence lives here, never browser key-value storage).
- [ ] Field Notes & Photos on Tag Details (photo capture + ~1200 px WebP/JPEG + pinch-zoom
      lightbox + delete confirmation) replacing the Phase 1C placeholder.
- [ ] Real Pin/Edit unlock (move/drop pins with normalized coords, Undo Last Move,
      Copy Coords, custom tags, `field-verified` / `modified-in-field`).
- [ ] Recents & Pinned strip (last 5 viewed + watch-list) — currently announced as 1C.
- [ ] "Download All Sheets Offline" Settings button (warms the `drawings-v1` runtime cache).
- [ ] JSON/ZIP Backup Export & Import.
- [ ] Optional: read-only LOTO/isolation row on the card (data exists, UI deferred).

### Phase 2
- [ ] Generate `public/unit-data/models/unit-dummy.glb` (Y-up, 1 unit = 1 m) with meshes named
      `C_101`, `DECK_03`, `E_102`, `P_101A`, `P_101B`, `V_002A`.
- [ ] Three.js viewer: `GLTFLoader`, `OrbitControls`, deck selector, mesh highlight,
      `LOCATE IN 3D` fly-to (replaces the `PhaseNotice` stub), `Raycaster` pins when unlocked,
      full dispose-on-unmount.

## Known Issues / Gaps

1. **`models/` is empty** (not tracked by git) while `manifest.model3d.file` points to
   `models/unit-dummy.glb` — handled: the 3D tab is a placeholder, nothing tries to fetch it.
2. **No `verificationStatus` / `parentTag` / `quickChecks` / `typicalRefs` / `section`** in the
   synthetic pack — modelled as optional and absent-safe.
3. **Bilingual EN/FR `keywords`** exist only in English — search accepts FR tokens when present.
4. **`scripts/demo.py`** still hardcodes `Path.home() / "Desktop/Ops-companion/public/unit-data"`
   (cosmetic; it is outside `public/` so it never ships).
5. **Theme preference is not persisted** yet (session-only by design; Dexie `settings` in 1C).
6. **No automated test runner** — verification is build + URL gate + storage grep + SW audit +
   headless-Firefox scenario harness; adding Playwright would need approval.
7. **Pins behind the docked card** need the card closed (or the sheet panned) before tapping;
   only the selected pin is auto-panned clear (`DrawingViewer` §3c).
8. **Pins are not keyboard-focusable** (map-level hit test); search + ASSETS are the
   accessible routes.
9. **Bare numeric search tokens do not match a longer interlock number** (`104` ≠ `I-1040`);
   typing `1040` or `i1040` does. Deliberate, so loop queries stay clean.

## Deferred / Non-Goals (do not build)

Login, cloud sync, OCR, AR camera overlays, live DCS integration, shift handover logs,
analytics/telemetry.

