# Phase 1B — Search, Cards, Tag Details, Assets, Back Stack (implementation & verification log)

_Completed: 2026-12-27_

## Scope shipped

Prefix-insensitive fuzzy search drawer (real top-bar input), interactive pins with the
compact 3-second card, full-screen Tag Details, Interlock detail modal, ASSETS directory
(area-grouped, off-by-default inactive/dismantled), viewer inactive-pin toggle, and an
Android-Back overlay stack synced with `history.pushState`.

**Not in this phase (deliberately):** Dexie/IndexedDB, field notes/photos, Pin/Edit mode
(unlock, move pin, custom tags), theme persistence, backup/restore, Three.js, Recents &
Pinned, browser key-value storage of any kind. No new dependency was added.

## File map

```text
src/types/ui.ts                     FocusRequest { sheetId, x, y, nonce }
src/types/unitData.ts               meshName / coords3d now nullable; OverlayId removed
src/lib/search.ts                   normalizeTagId, tokenizeQuery, buildSearchIndex,
                                    searchTags, matchRanges, interlockMatches
src/lib/catalog.ts                  assetCategory (PSV wins over valve), categoryCounts,
                                    statusCounts, groupAssetsByArea
src/lib/alarms.ts                   alarmSlot(s), normalRangeText/ValueText/BandText,
                                    alarmBarModel (finite-anchor segments only)
src/lib/lineSpec.ts                 decodeLineNumber, lineSpecChips (legend.json driven)
src/lib/interlocks.ts               interlockById, resolveInterlocks, interlockSummary
src/lib/tags.ts                     findTag, tagSheetRef/Entries, primarySheetEntry,
                                    tagPrefix, formatCoords, assetMetaBits
src/lib/clipboard.ts                copyText (async clipboard + execCommand fallback)
src/lib/pins.ts                     pinsForSheet(tags, sheetId, { includeInactive })
src/lib/sheets.ts                   sheetById, sheetTabFor
src/ui/useOverlayStack.ts           history-synced Layer stack (push/closeTop/dismissAll)
src/components/common/BottomSheet   zIndex, topLayer, variant 'sheet'|'modal'|'search',
                                    autoFocusClose; Escape removed (shell owns it)
src/components/common/              CategoryChips.tsx, ToggleSwitch.tsx
src/components/search/              SearchDrawer, SearchResultRow, SheetChooserSheet,
                                    Highlight
src/components/tags/                TagBits (CopyButton/StatusPill/HazardChip/
                                    FailActionBadge/TypeChip), AlarmRangeBar,
                                    LineSpecChips, InterlockCard, TagCardSheet,
                                    TagDetailsScreen, InterlockModal, PhaseNotice
src/components/assets/              AssetsDirectory, AssetRow   (AssetsPlaceholder deleted)
src/components/viewer/              DrawingViewer (pin hit test, focus, pan, selection),
                                    DrawingTab (inactive toggle), pinIcon (44px box)
src/components/shell/TopBar.tsx     real <input type="search">, focus/blur on layer state
src/components/shell/AppShell.tsx   data-top-layer (lifts the top bar above search)
src/App.tsx                         overlay stack, jump/focus plumbing, layer rendering
src/styles/                         tokens.css, base.css, viewer.css (+ search.css, tags.css,
                                    assets.css imported from main.tsx)
```

## Contracts & rules

### Overlay stack ↔ browser history (`src/ui/useOverlayStack.ts`)

- `Layer = search | card | details | interlock | sheetChooser | legend | picker | settings`.
  Render order = stack order, `z-index = 1000 + index * 10`; the card lives inside
  `.app-main` (which is `isolation: isolate`), so it can never paint over TopBar/BottomNav.
- `push(layer)`: no-op when the same layer is already on top (tapping the search bar twice
  never stacks a second drawer); `card → card` replaces the top layer in place (same depth);
  otherwise `history.pushState({ opsDepth: n }, '')`.
- The stack is **only** popped inside `popstate`, truncating to `event.state.opsDepth`.
  Every close — X, backdrop, Esc, Android Back — routes through `history.back()`, so the
  stack and history cannot desync (no double-tap, no accidental app exit).
- `dismissAll(then?)`: `history.go(-depth)`; a follow-up action (jump + card) runs from the
  resulting `popstate`, never immediately after `go()`. `depth === 0` short-circuits so
  `history.go(0)` (page reload) can never happen.
- Esc is handled once in `App` (`closeTop()`); `BottomSheet` no longer listens for it, so
  buried sheets never close out of order.
- Search drawer: `variant="search"` + `autoFocusClose={false}` — the top bar keeps focus
  (real input), the sheet is padded below the lifted top bar
  (`.app-shell[data-top-layer='search'] .topbar { z-index: 1001 }`), so the first result row
  is never hidden. When the layer closes (incl. popstate) `TopBar` blurs the input and `App`
  clears the query + filters.

### Jump / focus

- `App.jumpToSheet(sheetId, { x?, y?, tag? })` picks the tab from `sheet.type`
  (`sheetTabFor`), sets `sheetByType`, bumps `selectedTagOverride` and emits a `FocusRequest`
  nonce. Non-finite `x/y` (off-page links without coords) switches sheet **without** zooming.
- `DrawingViewer` applies a request only when `sheetId` matches and the nonce is new:
  `setView(pin, max(currentZoom, ceil((fitZoom + 1.5) / 0.25) * 0.25))` → label-reveal
  threshold reached, then calls `onFocusApplied(nonce)`; `App` clears the request, so a later
  remount (ASSETS/3D tab) never re-jumps to an old pin.
- Search row taps (`dismissAll` → jump → open card), the sheet chooser, the card's "Also on …"
  chips and Details' sheet / off-page buttons all converge on that one path.

### Pins, hit test, selection

- `tagPinIcon({ label, selected, inactive })`: `iconSize [44,44]`, `iconAnchor [22,22]`.
  **`.tag-pin` must stay `position: absolute`** — overriding Leaflet's
  `.leaflet-marker-icon` with `relative` puts markers in normal flow so every pin after the
  first drifts +22 px (found and fixed during verification).
- Markers stay `interactive: false`; `map.on('click')` resolves the **nearest pin centre within
  22 px** (44 px target). PT-104 and PI-104 are ~20 px apart at fit zoom, so DOM hit boxes
  would let the top marker swallow taps. No pin hit → `onBackgroundClick` (closes the card).
- Pins rebuild when `selectedTag` / `includeInactive` change (≤ 8 markers).
  - `.is-selected`: filled accent dot + halo; its label stays visible at fit zoom even when
    `data-pin-labels="off"`.
  - `.is-inactive` (`status !== 'active'`): dashed muted ring, dashed label.
- **Card clearance:** when the card is docked and the selected pin would sit behind it,
  `map.panBy([0, -delta], { animate: false })` nudges the map so the pin clears the card top
  by 28 px. The inset comes from the card's **layout height** (`offsetHeight`), not
  `getBoundingClientRect()` — the `sheet-in` animation's 24 px translate otherwise
  under-reports the covered area (found during verification).
- Known trade-off: pins behind the docked card are not tappable until the card is closed or
  the sheet is panned/zoomed; only the selected pin is auto-panned clear.

### Search normalization (`src/lib/search.ts`)

- `stripSeparators`: lowercase + drop everything non `[a-z0-9]`.
- `normalizeTagId`: strip separators, then drop a leading numeric unit prefix
  `^\d+(?=[a-z])` (`100-PT-104` → `pt104`, bare loop `104` stays `104`).
- Query tokens are split on **whitespace first**, then normalized; each token carries
  `plain` (separator-stripped) and `id` (unit-prefix-stripped).
  - `id` is used for tag IDs, `altTags` and loops.
  - `plain` is used for line numbers, descriptions, service, keywords and interlocks — so a
    pipe size inside a line number (`8"`) stays distinct.
- Linked interlocks: a letter token (`i1040`, `i-1040`, `i10`) matches anywhere in the ID; a
  bare numeric token must equal the **whole** interlock number. Without this, `104` also
  pulled in `C-101` (linked to `I-1040`); now `104` → `PT-104`, `PV-104`, `PI-104` and
  `1040` / `I-1040` → the linked tags.
- Token-AND matching, rank per token (exact tag 0 → tag prefix 1 → tag contains 2 → altTag 3
  → tagPlain 4 → loop 5 → line 6 → interlock 7 → text 8), ties broken by pack order so
  results never shuffle. Empty query lists every eligible tag. Never auto-jumps.
- `inactive` / `dismantled` excluded unless `includeInactive`; the category filter shares
  `assetCategory()` with ASSETS.
- `matchRanges` builds a separator-tolerant regex (`104` → `1[^a-z0-9]*0[^a-z0-9]*4`) so the
  matched fragment is highlighted inside `PT-104`.

### Catalog / ASSETS directory

- `assetCategory`: `interlock` → interlock; `instrument` → instrument; `valve` +
  (`/^psv/i` tag or `/safety\s+relief/i` subtype) → psv, else valve; everything else →
  equipment. Mutually exclusive: ALL 15 = 6 + 4 + 3 + 1 + 1 (this pack).
- Chips show **dataset** counts (like the mockup); the list respects category + inactive
  toggle + inline filter. Header text `13 Active · 2 Inactive`. Area grouping is first-seen
  (`location.area`, fallback `Unassigned`).
- Row tap opens Tag Details; `P-009A` (no `sheets[]`) renders `NO SHEET PINNED` with the
  primary jump disabled.

### Tag Details / card absent-safety

- Alarm boxes: each of `LL/L/H/HH` is `number | 'HOLD' | null` → `1.4 kg/cm2g`, a muted
  `HOLD` badge, or `—`; the NORMAL box uses the `normalRange` band. `alarmBarModel` builds
  segments only from finite anchors and returns `null` when nothing numeric exists, so `NaN`
  is impossible. A missing setpoint adds "Some setpoints are not defined in tags.json".
- Line spec: `decodeLineNumber` + `lineSpecChips` — fluid/insulation meanings come from
  `legend.json`; unknown suffixes (`CS`, `SS`) are shown verbatim, never invented; an
  unparseable line number renders as one raw chip.
- Interlocks: `resolveInterlocks` splits found vs missing IDs; missing ones render a dashed
  card and the modal reports "not present in interlocks.json".
- Optional v2 fields (`verificationStatus`, `parentTag`, `quickChecks`, `typicalRefs`,
  `section`) only render when present. `meshName` / `coords3d` nulls render `—`.
- `LOCATE IN 3D` is a stub in both card and details: `PhaseNotice` ("arrives in Phase 2 — will
  fly to mesh C_101" / "no 3D mesh for this tag"), auto-clears after 3.2 s.
- Field notes & photos: read-only `fieldNotes` from `tags.json` (labelled "Source note") plus
  a Phase 1C placeholder; nothing editable.
- Copy: `CopyButton` stops propagation (search rows / asset rows are tappable) and shows
  `Copied` only when `copyText` resolves true, else `Copy failed`.

## Verification log (2026-12-27)

### 1. Build / gate / audit

```text
npm run build       → tsc -b + vite build, exit 0, no warnings
                      PWA v2.0.0 · generateSW · precache 16 entries (493.60 KiB)
npm run verify:urls → scanned 68 files, 26 matches / 7 pinned URL strings, exit 0
grep -rnE 'localStorage|sessionStorage' src/ index.html → 0 matches
sw audit            → 16 precache entries, DUPLICATES none, DRAWINGS IN PRECACHE 0,
                      EMITTED ASSETS NOT PRECACHED none, CacheFirst drawings-v1 route intact
```

### 2. Headless Firefox 162 scenarios (throw-away harness in `/tmp`, not committed)

Same technique as 1A (Node same-origin proxy → iframe page → `/__report` POST, held open by a
`/hold?ms=` image), extended with a multi-step scenario runner. 16 scenarios at **393×852**
and **412×915** — all 32 reports `ok: true`. After the final dead-code cleanup a 6-scenario
smoke re-run (search/pin/card/details/jump/assets/allPins) was green too.

| Scenario | Result |
|---|---|
| `search104` | `104` → exactly `PT-104, PV-104, PI-104` ("3 results for “104”"); `100-pt-104` and `pt 104` → `PT-104`; top-bar input focused; Back closes the drawer, clears the query, blurs the input (`activeElement` BODY), depth 0 |
| `searchInactive` | `C-901` / `P-009A` hidden until the switch is on (`aria-checked` false → true); chips `ALL 15 / EQUIPMENT 6 / INSTRUMENTS 4 / VALVES 3 / PSVs 1 / INTERLOCKS 1` |
| `pinCard` | pin tap → card `PT-104`, selected pin highlighted, `Loop 104`, `Normal 1.8 kg/cm2g (1.5 – 2.1)`, `L: 1.4 · H: 2.2 · HH: 3.5`, `I-1040`, location line; copy → `Copied`; `LOCATE IN 3D` → "arrives in Phase 2 — will fly to mesh C_101"; background tap closes (depth 0) |
| `cardToDetails` | depths 1 → 2 (details) → 3 (modal `Interlock I-1040`, voting 1oo1, 2 actions, OPEN SHEET) → Back closes **one layer each**: 2 → 1 → 0; alarm boxes `LL: —`, `L: 1.4 kg/cm2g`, `NORMAL: 1.5 – 2.1 kg/cm2g`, `H: 2.2 kg/cm2g`, `HH: 3.5 kg/cm2g`; line chips `8"`, `Hydrocarbon`, `CS`; footer `LOCATE IN 3D` + `VIEW ON P&ID (SYN-PID-001)`; no `NaN`/`undefined`/`null` text |
| `jumpPv104` | `SHEETS (2)` badge → chooser (`SYN-PID-001 · current`, `SYN-PID-002`) → pick 2nd → sheet `SYN-PID-002`, `pinLabelsMode: on`, selected `PV-104`, card open, depth 1; closing the card keeps the selection |
| `assets` | default rows exclude `C-901`/`P-009A` (13 rows); toggle reveals both (`PUMP ROW A (3)`, `WEST PAD (1)`); `P-009A` details render with `NO SHEET PINNED` disabled; inline filter `104` → the three loop-104 tags |
| `inactivePins` | PLOT 4 pins → toggle → 5 incl. `C-901` with `is-inactive` (`border-style: dashed`, `rgb(107,124,143)`) → toggle off → 4; `PIN MODE: LOCKED` still a non-interactive `<span aria-disabled="true">` |
| `invert` | image `invert(1) hue-rotate(180deg)`, pin `filter: none` |
| `xSync` | card → X → closed **and** `opsDepth 0`; a following `history.back()` closes nothing |
| `ranges` | row tap → jump + card (search dismissed); `TI-105` → `H: HOLD`, `HH: HOLD` (2 hold boxes, no NaN); `LT-202` → `LL 300 / L 650 / H 1800 / HH 2100 mm`, footer `VIEW ON P&ID (SYN-PID-002)` |
| `stacks` | card → Legend (depth 2) → Back → card; card → Sheet Picker (depth 2) → pick sheet → picker closes, card stays, sheet switches |
| `allPins` | every one of the 6 `SYN-PID-001` pins opens **its own** card at depth 1 (nearest-pin hit test, not DOM boxes) |
| overflow (all 32 reports) | `documentElement.scrollWidth === clientWidth`, zero elements crossing the viewport (outside Leaflet panes) on P&ID, search drawer, card, details, interlock modal, assets |

Screenshots at 393×852 and 412×915 were compared against `mockup-search`, `mockup-pid`,
`mockup-details`, `mockup-assets`.

### 3. Not covered here

- Real Android Chrome install / `adb reverse` / Airplane-Mode run — still on the device
  checklist (`techContext.md`).
- Clipboard write in a real mobile WebView (the harness stubs `navigator.clipboard`;
  `copyText` falls back to `execCommand('copy')`).
- The harness lives in `/tmp` only; no test runner was added to the repo.
