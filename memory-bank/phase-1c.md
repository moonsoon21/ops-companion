# Phase 1C — Dexie Persistence, Field Tools, Offline Management (implementation & verification log)

_Completed: 2026-12-27_

## Scope shipped

Local persistence via **Dexie 4.4.7** (7 stores, explicit `version(1)`), field write tools
(locked Pin/Edit mode with tap-to-reposition + custom tags), Field Notes & Photos with a
lightbox, a real Settings modal (offline sheet download, storage meter + persistent storage,
versioned JSON backup export/import, Clear Local Data), and the Recents & Pinned strip.

**Not in this phase (deliberately):** Three.js / 3D viewer (still `Phase 2`, `LOCATE IN 3D`
stays the `PhaseNotice` stub), `models/*.glb`, any browser key-value storage, any new
dependency other than `dexie`, `vite.config.ts` changes (precache split untouched), LOTO row
on the card.

## File map

```text
package.json / package-lock.json     + dexie ^4.4.7 (only new dependency)
src/db/opsDb.ts                      Dexie instance, version(1) with 7 stores, row types,
                                     DEFAULT_SETTINGS, describeDbError, openDb()
src/db/opsValidate.ts                coord/MIME/row validators, parseSettingsRows, sortRecents
src/db/opsRepo.ts                    loadSnapshot + typed CRUD (settings, recents, pinned,
                                     overrides, notes, photos, customTags, clearAll,
                                     deleteCustomTagCascade, countPhotos) — never throws
src/db/OpsDataContext.tsx            provider: boot, optimistic settings, actions, backup/
                                     import/clear + refresh; status + statusMessage
src/lib/effectiveTags.ts             overrideKey, normalizeCustomTagId, customTagToRecord,
                                     buildEffectiveTags (tags + localTagIds + overriddenKeys)
src/lib/photos.ts                    decode → canvas → JPEG (≤1280 q0.75) + thumb (≤320 q0.7),
                                     newPhotoId, blobToDataUrl
src/lib/backup.ts                    BACKUP_FORMAT/VERSION, createBackup, decodeBase64DataUrl,
                                     parseBackup (validate + decode before any transaction),
                                     applyBackup (merge | replace)
src/lib/offlineSheets.ts             downloadSheets (progress/failed), hasActiveServiceWorker,
                                     countCachedSheets, countCachedSheetsSettled
src/lib/storage.ts                   readStorageInfo, requestPersistence, formatBytes
src/ui/useOverlayStack.ts            + lightbox & customTag layers, closeTopThen,
                                     push depth derived from history.state.opsDepth
src/theme/ThemeContext.tsx           theme derived from Dexie settings (night default)
src/components/search/RecentsPinnedStrip.tsx   PINNED + RECENTS chips (inner-row scroll only)
src/components/search/SearchDrawer.tsx         strip + localTagIds → rows
src/components/search/SearchResultRow.tsx      LOCAL badge
src/components/assets/AssetsDirectory|AssetRow  local count in subtitle + LOCAL badge
src/components/tags/FieldNotesPhotos.tsx       note editor (explicit Save), photo capture,
                                               managed object URLs, two-step delete
src/components/tags/PhotoLightbox.tsx          full-res lightbox, pinch/drag/double-tap,
                                               caption edit, gesture-grace backdrop close
src/components/tags/TagCardSheet|TagDetailsScreen  star toggle, LOCAL badge, override
                                               "MOVED IN FIELD" + reset, local-tag delete
                                               (cascade confirm), notes/photos section
src/components/viewer/CustomTagSheet.tsx       compact new-local-tag form (collision-checked)
src/components/viewer/DrawingTab.tsx           real Pin Mode toggle + amber banner + undo/
                                               cancel/reset actions
src/components/viewer/DrawingViewer.tsx        unlocked tap flow (arm → move / place custom),
                                               local/moved/armed pin flags, label forcing
src/components/viewer/pinIcon.ts               local/moved/armed classes + LOCAL micro-badge
src/components/settings/SettingsSheet.tsx      offline · storage · backup · danger sections
src/styles/{notes,settings}.css                new; tokens/viewer/search/tags extended
src/styles/{search,tags,viewer,tokens}.css     quick-strip, local-badge/star, pin-mode-*,
                                               --local tokens (night + day)
```

`src/components/viewer/SettingsStubSheet.tsx` was deleted (replaced by `SettingsSheet.tsx`).

## Contracts & rules

### Dexie schema (`src/db/opsDb.ts`)

```ts
this.version(1).stores({
  settings:     'key',
  recents:      'tag, lastViewedAt',
  pinned:       'tag, pinnedAt',
  pinOverrides: '[tag+sheetId], tag, sheetId, updatedAt',
  fieldNotes:   'tag, updatedAt',
  photos:       'id, tag, createdAt',
  customTags:   'tag, createdAt',
})
```

- `settings` is key-value: `theme: 'night' | 'day'`, `includeInactivePins: boolean`
  (`DEFAULT_SETTINGS` = night + false; a row is only written when the operator changes it).
- `recents` is capped at **10** (`RECENTS_LIMIT`) on every write and after an import merge.
- `pinOverrides` uses the compound primary key `[tag+sheetId]`; `putOverride` rejects
  non-finite / out-of-range coords, `loadSnapshot` drops invalid rows.
- `photos` stores the ~1280 px JPEG `blob` + a ~320 px `thumb` + `caption` + `createdAt`.
- `customTags` rows always carry `local: true`; `tag` is normalized
  (`trim().toUpperCase().replace(/\s+/g, '-')`, max 32 chars).
- `getDb()` is lazy (a browser without `indexedDB` never crashes at import); `openDb()` and
  every repo call catch and return `{ ok: false, error }` via `describeDbError`
  (Quota / MissingAPI / InvalidState / VersionError / Constraint / Blocked mapped to
  actionable text). The shell renders normally with `status = 'unavailable' | 'error'`.
- `deleteCustomTagCascade(tag)` removes the local tag **and** its recents, pinned,
  pinOverrides, fieldNotes and photos inside one `rw` transaction.

### Effective tag merge (`src/lib/effectiveTags.ts`)

- Effective tags = `tags.json` records + `customTagToRecord()` rows + `pinOverrides` applied to
  their `sheets[].x/y` at read time. **`tags.json` is never mutated** (verified byte-identical
  in the harness).
- An official record always wins over a local row with the same id.
- `localTagIds` (Set) drives the LOCAL badge on pins / search rows / asset rows / card /
  details; `overriddenKeys` (`tag|sheetId`) drives `.is-moved` and the reset actions.
- `customTagToRecord` fills every field absent-safely (`alarms` all `null`, `normalRange: null`,
  `interlocks: []`, `location: null`, `sourceRev: 'LOCAL'`,
  `verificationStatus: 'source-unverified'`).

### Overlay stack (`src/ui/useOverlayStack.ts`)

- Layer union now also has `{ kind: 'lightbox'; tag; photoId }` and
  `{ kind: 'customTag'; sheetId; x; y }`; close order is
  `lightbox → interlock/legend/picker/settings/customTag → details → card → search`.
- `push` derives its depth from **`history.state.opsDepth`** (`max(stateDepth, layers.length)+1`)
  so a push that runs inside a `popstate` follow-up lands on the right depth.
- New `closeTopThen(then)`: `history.back()` and the follow-up runs from the resulting
  `popstate` (used by the Custom Tag sheet to hand off to the new tag's card). `closeTop`
  keeps its zero-arg signature (never pass it straight as `onClick`).

### Pin Edit mode

- `pinModeUnlocked` lives in `App`; **always false on load**, and an effect force-relocks (and
  clears the armed pin + single-level undo slot) on tab change and sheet change; `openSearch`
  also relocks; unlocking closes the docked card.
- Unlocked tap flow (map-level 44 px nearest-pin test, markers stay `interactive: false`):
  - tap a pin → arm it (`.is-armed`, banner "Tap the new position for <TAG>");
  - tap the armed pin again → disarm (no override written);
  - tap anywhere else with a pin armed → `putOverride` at `latLngToNorm` (clamped 0–1), armed
    clears, `lastMove` records the previous override (or `null`) for Undo;
  - tap an empty spot with nothing armed → `push({ kind: 'customTag' })` at that spot.
- Banner actions: `Cancel move`, `Undo last move`, `Reset <TAG> to default`.
- Details → Sheets also shows `MOVED IN FIELD` + `Reset pin to default` per overridden sheet.
- `.tag-pin` still `position: absolute`; `data-pin-labels` is forced `on` and
  `data-pin-mode="unlocked"` is set on the map container while unlocked.
- **Gotcha found in verification:** the amber banner shrinks the map container, so pin
  *screen* pixels are not comparable across lock/unlock — persistence must be asserted in
  normalized `[0..1]` coordinates (the harness measures the pin against the sheet image rect).

### Field notes & photos

- Static `tags.json` `fieldNotes` stays read-only ("Source note (tags.json)").
- Personal note: textarea + explicit **Save note** (disabled until dirty), status line
  `Saved HH:MM` / `Unsaved changes`, empty save deletes the row.
- Photo input: `<input type="file" accept="image/*" capture="environment">` (visually hidden,
  triggered by the Add photo button) → `compressImage` (createImageBitmap with `<img>`
  fallback → canvas → `toBlob('image/jpeg', 0.75)`) → `putPhoto`.
- Thumbnails render from object URLs created per list and **revoked on every list change and
  on unmount**; the lightbox creates its own URL from the full-resolution `blob` and revokes it
  on close/unmount.
- Lightbox is pushed as a layer (topmost): pointer-event pinch (1–4×), drag pan when zoomed,
  double-tap 1×/2×, caption edit, backdrop close ignored within 400 ms of a pan/pinch.

### Backup format

```jsonc
{
  "format": "ops-companion-backup",
  "version": 1,
  "exportedAt": "ISO-8601",
  "unitCode": "U100-DEMO", "unitName": "…", "sourceRev": "SYNTH-Rev0",
  "data": { "settings": [], "recents": [], "pinned": [], "pinOverrides": [],
            "fieldNotes": [], "photos": [], "customTags": [] }
}
```

- Photos are `data:image/{jpeg|png|webp};base64,…` (`blob` + optional `thumb`).
- Export: reads the tables, converts blobs via FileReader, downloads
  `ops-companion-<unitCode>-<YYYYMMDD-HHmm>.json`; the blob URL is revoked **after 5 s**
  (`EXPORT_REVOKE_DELAY_MS`) so mobile Chrome does not truncate the download.
- Import: `parseBackup` validates everything (format marker, version, 7 arrays, per-row types,
  coords 0–1, MIME allowlist) and **decodes every data URL to a Blob before any transaction**;
  malformed / wrong-format files return an error and write nothing.
  `applyBackup` runs one `rw` transaction across all 7 stores (`merge` = bulkPut, `replace` =
  clear + bulkPut) and prunes recents; any failure aborts the whole transaction.
  Imported `customTags.sheetId` is **not** checked against `manifest.sheets`.
- After merge/replace `OpsDataProvider.refresh()` re-hydrates the React state, so **theme and
  includeInactivePins update immediately**.

### Settings modal (`SettingsSheet.tsx`)

- Offline: `Download All Sheets Offline` → sequential `fetch(unitDataUrl(file), { cache:
  'no-store' })`, **`res.ok` required** before a sheet counts toward `n/total`, body consumed,
  failures listed with `Retry failed (n)`; the cached counter polls briefly
  (`countCachedSheetsSettled`) because Cache Storage can lag the SW response; a dev-server
  note appears when no service worker is active.
- Storage: `navigator.storage.estimate()` usage/quota + `persisted()` + `Request Persistent
  Storage` (`persist()`), all absent-safe.
- Danger: `Clear Local Data…` → inline two-step confirm → `clearAll()` (theme returns to night).
- Safety footer unchanged: `Ref: <rev> — Verify in field for live/PTW/LOTO decisions.`

## Verification log (2026-12-27)

### 1. Install diff

```text
npm install dexie@^4.4.7 → added 1 package, 354 packages audited
package.json  +1 line ("dexie": "^4.4.7")
package-lock.json  7 insertions (dexie only — no dexie-react-hooks, no other package)
npm view dexie dist-tags → latest 4.4.7
```

### 2. Build / gates / audit

```text
npm run build        → tsc -b + vite build, exit 0
                       vite 8.4.6 · 2313 modules · dist/assets/index-*.js 592.41 kB (gzip 179.91 kB)
                       dist/assets/index-*.css 50.78 kB (gzip 9.48 kB)
                       (!) chunk > 500 kB warning (Dexie added ~70 kB) — informational, vite.config.ts untouched
                       PWA v2.0.0 · generateSW · precache 16 entries (653.96 KiB)
npm run verify:urls  → **exit 0** — scanned 83 files, 28 matches / 9 pinned URL strings
                       (the 2 Dexie error-text URLs are pinned in EXACT_ALLOWLIST, see below)
grep -rnE 'localStorage|sessionStorage' src/ index.html → 0 matches
grep -c localStorage dist/assets/index-*.js           → 0 (Dexie 4 does not touch it)
dist/sw.js audit     → 16 precache entries, DUPLICATES none, DRAWINGS IN PRECACHE 0,
                       only the 3 drawings un-precached, CacheFirst drawings-v1 + maxEntries 32 intact
```

### 3. Headless Firefox 162 (throw-away harness in `/tmp/ops-harness`, not committed)

Same technique as 1A/1B: Node same-origin static server for `dist/` → harness page with a
393×852 / 412×915 iframe → scenario runner → `/__report` POST. Fresh Firefox profile per run,
**8 scenarios at both viewports — 16/16 reports `ok: true`**.

| Scenario | Result |
|---|---|
| `themePersist` | cold boot `night` → toggle → `day` → reload → still `day`, `theme-color` `#F5F7FA` |
| `recentsPinned` | PT-104 starred (+card star `is-pinned`), PV-104 viewed → drawer strip `PINNED [PT-104]`, `RECENTS [PV-104, PT-104]` → reload → strip intact → chip tap opens the card |
| `pinMove` | locked by default; unlock → amber banner; tap pin → armed; tap armed pin → disarmed **without** an override; re-arm → tap dest → `.is-moved`; lock → reload → normalized coords identical (`0.7401, 0.1903` @393 / `0.7542, 0.1538` @412), still locked; Details `Reset pin to default` → back to `0.4802, 0.3603`; `tags.json` byte-identical |
| `customTag` | unlock → empty tap → sheet → save `TI-999` → card with LOCAL badge; pin `is-local` + `LOCALTI-999` label; survives reload; search row LOCAL; ASSETS subtitle `15 tags from unit-data/tags.json · 1 local · 16 in the register` + row LOCAL; details "Local tag — added on this device" |
| `notesPhotos` | note saved (Saved HH:MM) → reload → text persists; input `accept="image/*"` + `capture="environment"`; synthetic canvas JPEG → thumbnail 320×200 from `blob:` URL; Lightbox 640×400 (full blob) on top (`z 1030 > details 1020`, depth 2 → 3); Back closes **only** the lightbox and restores depth 2; photo + note survive reload; read-only "Source note" kept |
| `offlineSheets` | SW active → `Download All Sheets Offline` → `3/3 sheets downloaded`, counter `3/3 sheets in the offline cache`, `caches.open('drawings-v1')` holds exactly the 3 PNGs |
| `backupRestore` | export captured (format/version/unitCode match, 7 stores, counts `{settings:1, recents:3, pinned:1, pinOverrides:1, fieldNotes:1, photos:1, customTags:1}`, photo is `data:image/jpeg;base64,…`, theme row = day); malformed JSON + wrong format rejected with no import panel; Clear Local Data (two-step) → theme back to night, counts 0; Import → Merge → theme re-hydrated to day → override, local tag, note and photo restored → reload → still present |
| `regression` | invert: image `invert(1) hue-rotate(180deg)`, pin `none`; horizontal overflow `scrollWidth === clientWidth` (393/393 and 412/412, zero offenders) on Settings, Custom Tag sheet, Tag Details and the Lightbox |

### 4. Bug found and fixed during verification

The offline counter could report `2/3` right after a `3/3` download: Cache Storage can lag the
service-worker response. `countCachedSheetsSettled(sheets, expected)` now polls (≤2.5 s, 120 ms
step) before the counter is set; both viewports report `3/3` consistently.

## Open items / known issues

1. ~~`verify:urls` RED~~ — **resolved with user approval (2026-12-27).** Dexie's minified bundle
   carried two exact URL strings inside its own error messages (never fetched):
   - `https://tinyurl.com/y2uuvskb` — `MissingAPI: 'IndexedDB API missing. Please visit …'`
   - `http://bit.ly/2kdckMn` — `PrematureCommit('Transaction committed too early. See …')`

   Both were added to `EXACT_ALLOWLIST` in `scripts/check-no-external-urls.mjs` as **exact
   strings** (no domain wildcards) with the justification "Dexie error text, never fetched".
   `npm run verify:urls` → **exit 0**, scanned 83 files, 28 matches / 9 pinned URL strings.
2. Bundle-size warning (`592 kB` chunk) — could be silenced with `build.chunkSizeWarningLimit`
   or a Dexie vendor chunk, but `vite.config.ts` was intentionally left untouched (user
   confirmed: leave as-is for now).
3. The harness lives in `/tmp/ops-harness` only; no test runner is committed.
4. Not covered: real Android Chrome install / Airplane-Mode run; `navigator.storage.persist()`
   grant prompt (asserted only as absent-safe UI in Firefox).



