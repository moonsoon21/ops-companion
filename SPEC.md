# Ops Companion — Field Reference App Specification (v2)

## 1. Purpose & Target Environment
Offline-first Android mobile PWA giving a process operator a fast (3-second,
one-handed) reference to locate instruments, valves, equipment, safety
interlocks, and line specs across P&IDs, a Plot Plan, and a low-poly 3D blockout.

- **Primary devices:** Android Chrome portrait (`393–412px` wide, e.g., Poco F3 / Realme C67).
- **Theme modes:** True dark default (OLED-friendly for night shifts, `#0B0F14` cold-boot background to avoid white flash) + compact **Day / Night** high-contrast toggle in header for bright sunlight.
- **Drawing invert:** Independent **Invert Sheet** toggle on the P&ID/Plot viewer (CSS `invert` + `hue-rotate(180deg)` applied *only* to the drawing image layer, never to pins/badges) so light-background scans stay readable at night.
- **Install & offline:** Chrome-installed PWA tested over `localhost` / `adb reverse`, working in Airplane Mode.
- **Ergonomics:** Thumb-zone primary controls (`>=44px` tap targets), glove-friendly spacing, and Android Back button handling (`history.pushState`) closing topmost overlay (Lightbox → Interlock Sheet → Equipment Card → Search Drawer) before exiting the app.
- **Safety footer:** Subtle 1-line muted footer inside cards/settings: `Ref: <sourceRev> — Verify in field for live/PTW/LOTO decisions.`

## 2. Locked Tech Stack & Air-Gapped Rule
- React + TypeScript + Vite (lean state via React Context + hooks; no Redux or heavy UI frameworks like MUI/Ant)
- Styling: Tailwind CSS or local CSS custom properties (bundled locally)
- Icons: `lucide-react` (bundled locally)
- 2D Viewer: Leaflet (`L.CRS.Simple`)
- 3D Viewer (Phase 2): Three.js (`GLTFLoader`, `OrbitControls`, `Raycaster`)
- Local persistence: IndexedDB via `Dexie` or `idb` (never `localStorage` for user data)
- PWA / Offline: `vite-plugin-pwa` (Workbox)
- **Zero-CDN rule:** No Google Fonts, `unpkg`, `cdnjs`, external APIs, or telemetry. Build strictly against the synthetic pack in `public/unit-data/`.

## 3. Navigation & 4-Tab Shell
Keep a compact fixed top bar (unit badge, offline status dot, Day/Night toggle, Settings/Backup icon, fuzzy search bar) and 4 tabs matching `design/mockup-pid.jpeg` & `design/mockup-3d.jpeg`:

1. **`P&ID`**: Single active Leaflet `L.CRS.Simple` drawing overlay, colored tag pins, zoom/fit/reset controls, Invert Sheet toggle, locked Pin/Edit toggle, **Grouped Sheet Picker** (collapsible by unit section + fuzzy sheet ID/title search), and 1-tap **Legend / Line Decoder** modal (from `legend.json`).
2. **`3D`** *(Phase 2; graceful placeholder in Phase 1)*: Low-poly `.glb` blockout with `OrbitControls`, elevation deck selector/filter, named-mesh highlighting, camera fly-to, and `Raycaster` pin placement when unlocked.
3. **`PLOT`**: Reuses the exact same Leaflet component for top-down plot plan sheets with elevation labels on pins (graceful placeholder if no plot sheet exists in `manifest.json`).
4. **`ASSETS`**: Simple read-only directory grouped by unit section (`location.area` / `section`) with quick filter chips (`Equipment`, `Instruments`, `Valves`, `PSVs`, `Interlocks`, plus optional `Inactive / Dismantled`). Tapping any item opens its Equipment Card.

## 4. Core Daily Features (Anti-Bloat)
- **Prefix-insensitive Fuzzy Search:** Normalize queries by stripping spaces, hyphens, and leading unit prefixes (`100-`, `10-`). Typing `104` lists `PT-104`, `PV-104`, and `PI-104` in a scrollable bottom list instead of auto-jumping. Search across `tag`, `altTags`, `loop`, `lineNumber`, `description`, `service`, `interlocks`, and bilingual EN/FR `keywords`. Default filter: `status === "active"`, with a visible toggle to include `inactive` and `dismantled`.
- **Recent & Pinned Strip:** Compact horizontal chip row (last 5 viewed tags + user-pinned watch-list items for the current shift).
- **3-Second Equipment Card (Bottom Sheet):**
  - Tag (with 1-tap copy), subtype, status pill (if non-active), `verificationStatus` badge (`source-unverified` | `field-verified` | `modified-in-field`), and pin-to-watchlist toggle.
  - Prominent fail-action badge (`FO` / `FC` / `FL`) for control/shutdown valves and hazard chips (`H2S`, `Flammable`, `High Temp`, `Corrosive`, `Caustic/NaOH`, `Rotating`).
  - Operating range (`min–max`, `value`, `unit`) + `LL / L / H / HH` limits (render `"HOLD"` cleanly as a muted warning badge, never `NaN`).
  - Line number (1-tap copy + tap to decode via `legend.json`), service, elevation, and stair/access note.
  - **Linked Interlocks:** Tapping an interlock ID (e.g., `I-2010`) opens a concise Cause → Voting (`e.g., 2oo3`) → Actions sheet populated from `interlocks.json`.
  - **Related Tags:** Clickable chips for `parentTag` and child tags (e.g., pump ↔ UV/gauge/PSV).
  - **Isolation / LOTO (read-only):** Collapsible row showing upstream, downstream, bypass, drain, vent, and `CSO`/`CSC` notes when present.
  - **Typical Refs & Quick Checks (optional):** Small chips for Seal Plan / Drain Type / Sample Point (`SC-1..4`) and optional 2–3 bullet `quickChecks` list.
  - Action buttons: **`LOCATE IN 3D`**, sheet jump button(s) (with sheet picker if tag sits on multiple sheets), **`Add Field Note / Photo`**, and muted `sourceRev` label.
- **Off-Page Jumps:** Tapping a `From / To` connector badge switches straight to the target sheet and centers/zooms on `[x, y]`.
- **Field Notes & Photos (IndexedDB):** Free-text note/override per tag + 1–2 attached photos compressed client-side (`~1200px` max side, WebP/JPEG). Thumbnails open full-screen with pinch-zoom and delete confirmation.

## 5. Locked Pin / Edit Mode (Supports New Custom Tags)
- Protected behind an explicit **Lock / Unlock** toggle in the viewer so thumbs cannot shift pins during rounds.
- When unlocked:
  - Tap sheet to drop or move a pin for an existing tag, saving normalized `[0.0–1.0]` coordinates relative to image dimensions (top-left origin).
  - **Create New Custom Tag** directly on the sheet (tag, description, type, failAction, lineNumber, elevation, note) stored in IndexedDB `customTags`—essential when field-discovering tags absent from the base JSON.
  - Mark any tag as `field-verified` or `modified-in-field`.
  - **Undo Last Move** + 1-tap **Copy Coords**.

## 6. Swappable Data Contract (`public/unit-data/`)
```text
public/unit-data/
├── manifest.json       # Unit metadata, units, sheet sections & dimensions, model3d path
├── tags.json           # Static base equipment/instrument/valve/PSV array
├── interlocks.json     # Normalized trip logic: id, trigger, voting, actions[], sourceSheet
├── legend.json         # Fluid codes, insulation flags (IH/IS/IT), ISA prefix meanings
├── drawings/*.png      # Schematic P&ID / Plot PNGs (~4000x2800px synthetic pack)
└── models/*.glb        # Low-poly blockout (Y-up, 1 unit = 1m, named meshes matching JSON)
