# Project Brief — Ops Companion

Foundation document. Distilled from `SPEC.md` (v2) and `.clinerules/` on Memory Bank initialization.

## What It Is

An offline-first Android mobile PWA ("Ops Companion") that gives a process operator a
**3-second, one-handed** reference to locate instruments, valves, equipment, safety
interlocks, and line specs across:

- P&ID sheets (2D, Leaflet `L.CRS.Simple`)
- A Plot Plan sheet (2D, same viewer component)
- A low-poly 3D blockout (Three.js, Phase 2)

## Core Requirements (Phase 1 — Daily-Use Scope)

1. **4-tab shell**: `P&ID`, `3D`, `PLOT`, `ASSETS` behind a compact fixed top bar
   (unit badge, offline status dot, Day/Night toggle, Settings/Backup icon, fuzzy search).
2. **2D viewers**: single active Leaflet drawing overlay, colored tag pins, zoom/fit/reset,
   Invert Sheet toggle, locked Pin/Edit mode, grouped Sheet Picker, Legend/Line Decoder modal.
3. **Fuzzy search**: prefix-insensitive (strips spaces, hyphens, leading unit prefixes such as
   `100-`/`10-`), searches `tag`, `altTags`, `loop`, `lineNumber`, `description`, `service`,
   `interlocks`, and bilingual EN/FR `keywords`. Default filter `status === "active"`.
4. **Recent & Pinned strip**: horizontal chip row (last 5 viewed + user watch-list).
5. **3-Second Equipment Card** (bottom sheet): tag with 1-tap copy, subtype, status pill,
   `verificationStatus` badge, fail-action badge (`FO`/`FC`/`FL`), hazard chips, operating
   range + `LL / L / H / HH` limits (`"HOLD"` rendered cleanly, never `NaN`), line number
   decode, linked interlocks (Cause → Voting → Actions), related tags, read-only LOTO/isolation,
   action buttons (`LOCATE IN 3D`, sheet jump, `Add Field Note / Photo`), `sourceRev` footer.
6. **Off-Page Jumps**: connector badge switches sheet and centers/zooms on `[x, y]`.
7. **Field Notes & Photos**: IndexedDB-backed note/override per tag + 1–2 photos compressed
   client-side (~1200px max side, WebP/JPEG), full-screen pinch-zoom, delete confirmation.
8. **Locked Pin/Edit Mode**: explicit unlock toggle; drop/move pins storing normalized
   `[0.0–1.0]` coords; create new **custom tags** (`customTags` store); mark tags
   `field-verified` / `modified-in-field`; Undo Last Move; 1-tap Copy Coords.
9. **PWA/offline**: precached app shell + JSON + `models/*.glb`; runtime cache-first for
   `drawings/*.png`; "Download All Sheets Offline" button in Settings; works in Airplane Mode.
10. **Backup**: 1-tap JSON/ZIP export & import in Settings.
11. **Ergonomics**: 393–412px portrait, ≥44px tap targets, thumb-zone controls, dark default
    (`#0B0F14` cold-boot background), Day/Night toggle, Android Back button closes topmost
    overlay in order Lightbox → Interlock Sheet → Equipment Card → Search Drawer.
12. **Safety footer** in cards/settings: `Ref: <sourceRev> — Verify in field for live/PTW/LOTO decisions.`

## Phase Boundaries

| Phase | Scope |
|-------|-------|
| **Phase 1** | P&ID + PLOT viewers, search, equipment card, interlocks, field notes/photos, custom tags, PWA offline, backup. `3D` tab is a **graceful placeholder**. Split into **1A** (shell + viewer — shipped), **1B** (search, card, Tag Details, interlock modal, ASSETS, Back stack — shipped), **1C** (Dexie persistence, notes/photos, pin unlock + custom tags, offline download, backup — shipped). |
| **Phase 2** | Three.js viewer: `.glb` blockout, `OrbitControls`, deck selector/filter, named-mesh highlighting, camera fly-to, `Raycaster` pin placement when unlocked. |

## Explicit Non-Goals

No login, no cloud sync, no OCR, no AR camera overlays, no live DCS integration, no shift
handover logs. No telemetry, no external CDNs, no external API calls (air-gapped).

## Data Contract (Swappable)

Everything the app reads lives in `public/unit-data/` and is synthetic-only:

```text
public/unit-data/
├── manifest.json       # unit metadata, units, sheets (id/title/type/file/width/height), model3d
├── tags.json           # array of tag records (equipment/instrument/valve/PSV/interlock)
├── interlocks.json     # id, trigger, voting, actions[], sourceSheet
├── legend.json         # fluids, insulation (IH/IS/IT), isaPrefixes
├── drawings/*.png      # synthetic sheets, 4000x2800 (runtime-cached, never precached)
└── models/*.glb        # low-poly blockout (Phase 2; directory is empty today — handle missing)
```

The generator that (re)writes the pack lives at `scripts/demo.py` — outside `public/`, so it is
never copied into the build output.

The app must never hardcode unit-specific tag IDs; it builds strictly from these files so a
different `unit-data/` folder can be swapped in.

## Definition of Done (Phase 1)

- Installs to Android Chrome over `localhost` / `adb reverse`, launches offline in Airplane Mode.
- A tag such as `PT-104` is reachable in ≤3 interactions from cold start.
- Pins survive reload (IndexedDB), notes/photos export & re-import intact.
- No network request other than to the local origin.

_Status after 1C:_ all four are demonstrated in headless Firefox at 393×852 and 412×915
(pins/notes/photos/overrides/local tags persist across reload, backup round-trips through
Clear Local Data, `drawings-v1` holds all 3 sheets) and `npm run verify:urls` exits 0. The
real-device install / Airplane-Mode pass is the remaining open check.
