# Active Context — Ops Companion

_Updated: 2026-12-27 (Phase 1C complete)_

## Current Focus

**Phase 1C is built and verified.** On top of the 1A shell/2D viewer and the 1B search, card,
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

