# Active Context — Ops Companion

_Updated: 2026-12-28 (real-pack local toolchain added)_

## Current Focus

**Real-pack local pipeline is ready (2026-12-28).** A local, plant-data-free toolchain under
`scripts/` plus `docs/REAL-DATA-RUNBOOK.md` reduces the manual work to running
`scripts/pack-wizard.sh` and placing pins visually:

- `scripts/01-setup-env.sh` — tool check (`pdftoppm`, `pdfinfo`, `python3`, `node`, `npm`,
  `adb`, optional `pngquant`) + lightweight venv (`openpyxl` only; `--with-xlsb`,
  `--with-pandas` opt-in; default `~/Documents/unit10-private/.venv`, `--venv PATH`).
- `scripts/02-rasterize-pdf.sh` — `pdftoppm -png -scale-to` → `drawings/<prefix>-NN.png`,
  optional starter/updated `manifest.json` (pure-stdlib PNG IHDR dims), `--clean-prefix`,
  `--singlefile`, `--dry-run`, >5 MB PNG flags with `pngquant` command, `maxEntries` warning.
- `scripts/03-convert-unit.py` — stdlib for JSON/CSV/PNG IHDR; lazy `openpyxl`/`pyxlsb`;
  `--inspect` (headers only, zero cell values), `--init-map` (EN/FR header synonyms →
  editable `mapping.json`), `--input/--map/--drawings/--out` → the 4 JSON files; keeps IDs/
  loops/lines as strings, `HOLD` alarms, `sheets: []` for unpinned tags, 3D fields `null`,
  staged pins in `[0.04, 0.96]`; auto-runs `04-validate-pack.py`.
- `scripts/04-validate-pack.py` — stdlib-only contract validator (manifest/PNG IHDR/sheet
  type/refs/finite non-bool coords/JSON size vs `maximumFileSizeToCacheInBytes`/sheet count vs
  `maxEntries`); no tag IDs or descriptions printed unless `--verbose`.
- `scripts/05-merge-pin-overrides.py` — writes backup `pinOverrides` (and optional
  `--promote-custom-tags`, off by default) into `tags.json`, backing up the original to
  `backups/` OUTSIDE the pack dir, then re-validates. Reports `applied`,
  `appended_sheet_entries`, `skipped_local`, `unknown_tags`.
- `scripts/06-build-real.sh` — validates pack, snapshots `public/unit-data`, copies ONLY the 4
  JSON + manifest-referenced `drawings/*.png` (+ `models/*.glb` if present), runs
  `npm run build`, audits `dist/sw.js`, restores the demo pack via EXIT/INT/TERM traps.
- `scripts/07-deploy-phone.sh` — `adb devices` guidance + `adb reverse tcp:4173 tcp:4173` +
  `npm run preview -- --port 4173 --strictPort`; `--clean-dist [--rebuild-demo]`.
- `scripts/pack-wizard.sh` — interactive menu 1→9, sanitizes pasted/dragged paths
  (quotes, whitespace, `~`, `\ ` / `\&`).

**Vite/Workbox caps bumped for real packs:** `maximumFileSizeToCacheInBytes` 5 MiB → **10 MiB**
(`10 * 1024 * 1024`) and `drawings-v1` runtime `maxEntries` 32 → **100** in `vite.config.ts`
(globs/globIgnores untouched). `.gitignore` gained `*.xls`, `*.csv`, `*.bak`; `.clineignore`
gained `*.xls`, `*.csv`, `*.bak`, `node_modules/` (plus `dist/` from the user's edit).

**Phase 1C remains built and verified.** On top of the 1A shell/2D viewer and the 1B search, card,
details, interlocks, ASSETS and Back stack, the app now persists everything through **Dexie
4.4.7** (7 stores, `version(1)`): theme + `includeInactivePins`, recents (cap 10), pinned
watch-list, pin overrides, personal field notes, compressed photos (≤1280 px JPEG + ~320 px
thumb) and local custom tags. It also has a real locked **Pin/Edit mode** (tap-to-reposition,
undo, reset, new local tag sheet), a full-screen photo **Lightbox** as the topmost Back layer,
the **Recents & Pinned** strip, and a real **Settings** modal (Download All Sheets Offline,
storage meter + persistent storage, versioned JSON backup export/import with Merge/Replace,
Clear Local Data).

`npm run verify:urls` is **exit 0**: Dexie's two error-message URL strings
(`https://tinyurl.com/y2uuvskb`, `http://bit.ly/2kdckMn`) were pinned in `EXACT_ALLOWLIST` as
exact strings ("Dexie error text, never fetched") with the user's approval.

Next up: **Phase 2** (Three.js viewer) or the small Phase 1 polish items listed below.

## Recent Changes (Phase 1C)

- `src/db/`: `opsDb.ts` (Dexie instance + `version(1)` + row types + `describeDbError` /
  `openDb`), `opsValidate.ts` (validators, `parseSettingsRows`, `sortRecents`),
  `opsRepo.ts` (`loadSnapshot` + typed CRUD, `deleteCustomTagCascade`, `clearAll`,
  `countPhotos` — every call returns `RepoResult`, never throws), `OpsDataContext.tsx`
  (provider: hydration with a dirty-settings guard, optimistic `updateSetting`, pinned/recents/
  overrides/notes/customTags actions, `exportBackup`/`importBackup`/`clearLocalData` + `refresh`).
- `src/lib/`: `effectiveTags.ts` (`overrideKey`, `normalizeCustomTagId`, `customTagToRecord`,
  `buildEffectiveTags` → `tags` + `localTagIds` + `overriddenKeys`), `photos.ts` (canvas
  downscale + JPEG + thumb, `newPhotoId`, `blobToDataUrl`), `backup.ts` (format constants,
  `createBackup`, `decodeBase64DataUrl`, `parseBackup`, `applyBackup`), `offlineSheets.ts`
  (`downloadSheets`, `hasActiveServiceWorker`, `countCachedSheets(Settled)`), `storage.ts`
  (`readStorageInfo`, `requestPersistence`, `formatBytes`).
- `src/ui/useOverlayStack.ts`: `lightbox` + `customTag` layers, `closeTopThen(then)`, and
  `push` now derives its depth from `history.state.opsDepth`.
- `src/theme/ThemeContext.tsx`: theme is derived from the Dexie `settings` store (night
  default, no browser key-value storage); import/clear re-hydrate it immediately.
- Search: `RecentsPinnedStrip.tsx` (PINNED + RECENTS chips, scrolling confined to the inner
  row), `SearchDrawer` takes `pinnedTags`/`recentTags`/`localTagIds`, `SearchResultRow` LOCAL badge.
- ASSETS: `AssetsDirectory` subtitle adds `N local`, rows badge LOCAL.
- Tags: `TagBits` gains `LocalBadge`; `TagCardSheet`/`TagDetailsScreen` gain the watch-list
  star, LOCAL badge, `MOVED IN FIELD` + `Reset pin to default`, and **Delete local tag**
  (two-step, mentions linked note/photos, cascade delete). `FieldNotesPhotos.tsx` (note editor,
  photo capture + grid + managed object URLs + two-step delete) and `PhotoLightbox.tsx`.
- Viewer: `DrawingTab` has the real `PIN MODE: LOCKED/UNLOCKED` toggle, amber banner,
  Cancel/Undo/Reset actions; `DrawingViewer` implements the unlocked tap flow and
  local/moved/armed pins; `CustomTagSheet.tsx` (compact form, collision-checked).
- Settings: `SettingsSheet.tsx` replaces the deleted `SettingsStubSheet.tsx`.
- Styles: new `notes.css`, `settings.css`; `tokens.css` gains `--local*`; `viewer.css` gains
  `pin-mode-toggle/banner/action` + `.tag-pin.is-local/.is-moved/.is-armed`; `search.css`
  gains `quick-strip`/`quick-chip` (old `.search-note` removed); `tags.css` gains
  `local-badge`, `star-button`, `jump-reset`, `action-button--danger`, `danger-confirm`.

## Decisions Made (confirmed by the user)

- **Pin move gesture:** tap-to-reposition (tap pin → arm → tap destination); tapping the armed
  pin again cancels. No Leaflet `draggable`, no pan/gesture conflict, glove-friendly.
- **Auto-relock:** on tab change, sheet change, opening Search, and reload. Undo slot + armed
  pin are cleared with it. Unlocking closes the docked card.
- **Field notes:** explicit `Save note` (not auto-save) with a `Saved HH:MM` status line.
- **Photos:** store the ≤1280 px JPEG **and** a ≤320 px thumbnail; caption editable in the
  Lightbox; `accept="image/*" capture="environment"`; delete is two-step.
- **Local tag delete:** two-step confirm naming linked note/photos; single `rw` transaction
  cascade over customTags, recents, pinned, pinOverrides, fieldNotes, photos.
- **Recents cap:** 10 (this prompt), not the 5 from the older note.
- **Clear Local Data** also resets the persisted theme to night (it lives in `settings`).
- **Backup:** `ops-companion-backup` v1 JSON; photo data URLs decoded to Blobs **before** the
  transaction; only `image/jpeg|png|webp` accepted; export blob URL revoked after 5 s; Merge vs
  Replace prompt; imported `customTags.sheetId` may be absent from `manifest.sheets`.
- Still true from 1A/1B: hand-written CSS custom properties, `design/mockup-*.jpeg` is the
  layout source of truth, pins stay `interactive: false` with the map-level 44 px hit test,
  `.tag-pin { position: absolute }`, Interlock matching rule, inactive/dismantled off by default.

## Next Concrete Steps

1. Optional polish (leave `vite.config.ts` alone for now — user confirmed): read-only
   LOTO/isolation row on the card, `field-verified` / `modified-in-field` marking UI (schema
   already has `verificationStatus`), Dexie vendor chunk / `chunkSizeWarningLimit` if wanted.
2. **Phase 2:** `models/unit-dummy.glb`, Three.js viewer, `LOCATE IN 3D` fly-to, `Raycaster`
   pin placement gated by the same Pin Edit toggle, full dispose-on-unmount.
3. Real Android Chrome install / `adb reverse` / Airplane-Mode pass (device checklist).

## Working Notes for the Next Session

- Read all six `memory-bank/` files first; `phase-1c.md` holds the 1C contracts + verification
  log, `phase-1b.md` / `phase-1a.md` the earlier baselines.
- Never touch `.clineignore`-matched paths (PreToolUse hook blocks them).
- Dexie: `getDb()` is lazy; every repo call returns `RepoResult` and never throws. `version(1)`
  is final — add `version(2)` for any schema change.
- Effective tags are built **only** in `App.tsx` (`buildEffectiveTags`); never read
  `data.tags` directly for pins/search/ASSETS.
- Overrides are `[tag+sheetId]`; `tags.json` is never written.
- The Pin Edit banner changes the map container height — compare pin positions in normalized
  coordinates (`latLngToNorm` / sheet-image rect), never pixels.
- Overlay stack: only mutate history in event handlers; closes go through `history.back()`;
  a push inside a popstate follow-up must use `history.state.opsDepth` (already in `push`).
- Cache Storage can lag the service worker: poll with `countCachedSheetsSettled` before
  reporting the offline counter.
- Real-pack audit is read-only on `src/`; `04-validate-pack.py` encodes the same contract:
  `SheetType` is only `pid | plot` (`src/types/unitData.ts:12`), `sheetsOfType` filters exact
  matches (`src/lib/sheets.ts:8-10`), `App.tsx:103-112` only ever requests `pid`/`plot`, and
  `groupSheets` labels unknown types via `TYPE_LABELS[sheet.type]`
  (`src/lib/sheets.ts:42`) → non-pid/plot sheets would be invisible; the validator rejects
  them with that explanation. Optional `section` on sheets (`src/types/unitData.ts:103`,
  `src/lib/sheets.ts:37-51`) is the only grouping control in the Sheet Picker; without it all
  sheets of a type sit in one filterable group (~60 sheets = long but working list).
  `downloadSheets` (`src/lib/offlineSheets.ts:36-51`) is sequential with no sheet cap — the
  previous eviction risk was only `drawings-v1 maxEntries: 32` (now 100). Unpinned tags
  (`sheets: []`) and `"HOLD"` alarms are already handled (`src/lib/tags.ts:23`,
  `src/lib/effectiveTags.ts:83`, `src/lib/alarms.ts:37-43`).

