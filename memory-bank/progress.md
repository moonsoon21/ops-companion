# Progress — Ops Companion

_Last updated: 2026-12-28 (real-pack local toolchain added)_

## Overall Status

**Phases 1A, 1B and 1C shipped and verified.** The PWA shell, 2D viewer, fuzzy search, compact
card, Tag Details, interlock modal, ASSETS directory and the Android-Back overlay stack are
backed by **Dexie 4.4.7** (7 stores, `version(1)`): theme/settings persistence, recents (cap
10), pinned watch-list, pin overrides, field notes, compressed photos and local custom tags.
Pin/Edit mode, the photo Lightbox (topmost Back layer), Recents & Pinned strip and the real
Settings modal (offline download, storage meter, JSON backup export/import, Clear Local Data)
are in.

Gates: `npm run build` clean (16 precache entries, 592 kB JS chunk), `npm run verify:urls`
**exit 0** (83 files, 28 matches / 9 pinned URL strings — the 2 Dexie error-text URLs are
pinned as exact strings), `grep localStorage|sessionStorage` in `src/` + `index.html` = **0**,
`dist/sw.js` audit clean (0 drawings precached, no duplicates, `drawings-v1` CacheFirst intact),
headless Firefox 162 **8/8 scenarios at 393×852 and 412×915**.

## Real-Pack Toolchain (2026-12-28)

Local, plant-data-free pipeline added under `scripts/` + `docs/REAL-DATA-RUNBOOK.md` (full
script map in `activeContext.md`). Config hardening: `vite.config.ts`
`maximumFileSizeToCacheInBytes` **10 MiB** and `drawings-v1 maxEntries` **100**; `.gitignore`
+ `*.xls`/`*.csv`/`*.bak`; `.clineignore` + `*.xls`/`*.csv`/`*.bak`/`node_modules/`
(+ the user's `dist/`). `src/`, `package.json`, `package-lock.json`, `public/unit-data/`
untouched.

Verified in a throw-away `/tmp/ops-pack-test` workspace (deleted afterwards; zero real data):
- `bash -n` on `scripts/lib/common.sh`, `01`, `02`, `06`, `07`, `pack-wizard`; `py_compile`
  on `03`, `04`, `05` → all clean.
- `01 --check-only` reports tools + optional `pngquant` missing (apt hint printed).
- `02`: dry-run (quoted/padded path with spaces & `&`), bad range abort, bad `--sheet-type`
  abort, bad prefix abort, pages 1–2 rasterize + starter manifest dims (600×400),
  `--singlefile` (400×267), `--clean-prefix` removes prior `<prefix>-*.png`.
- `03`: `--inspect` leaks zero cell values; `--init-map` maps all 23 FR/EN headers;
  `--dry-run` writes nothing; convert → 6 tags (4 pinned / 2 unpinned), duplicate row
  skipped, unknown sheet ref dropped, `0104` kept, `HOLD` kept, French comma decimals
  parsed, `nan`/`NaT` → null, staged coords inside `[0.04, 0.96]`, 3D fields null, starter
  interlocks/legend; provided `--interlocks`/`--legend` copied + validated; xlsx/xlsb
  without the optional libs fail with install guidance.
- `04`: valid pack PASS; 13 deliberately broken packs FAIL (raw `NaN`, bool coord,
  out-of-bounds y, `drawings/../` traversal, dimension mismatch, `type: "iso"`, duplicate
  sheet id, missing PNG, duplicate tag id, unknown sheet/interlock ref, `"HOLDING"` alarm,
  bad legend, >10 MiB tags.json, 101 sheets > maxEntries); stray-file pack PASSes with 4
  warnings; default output contains no tag IDs (`--verbose` shows them).
- `05`: invalid backup + backup-dir-inside-pack rejected; dry-run writes nothing; merge →
  `applied 3 / appended_sheet_entries 1 / skipped_local 1 / unknown_tags 1`, only pin
  coords changed (deep compare), original `tags.json` copied outside the pack, validator
  re-run PASS; `--promote-custom-tags` → `promoted 1 / duplicate 1`, `source-unverified`.
- `06` end-to-end against the fake pack: validator gate, demo snapshot, only manifest-
  referenced `drawings/*.png` + `models/*.glb` copied (stray txt + unreferenced PNG
  ignored), `npm run build`, `dist/sw.js` audit (`precache 17, drawings precached 0,
  maxEntries 100 ≥ 2`), `public/unit-data` restored **byte-identical** (sha256 tree diff +
  git status clean).
- `07`: `--clean-dist`, `--clean-dist --rebuild-demo` (U100-DEMO dist), no-device guidance
  (exit 1, manifest-only summary `unitCode/sheets`); final demo `dist/` restored via plain
  `npm run build` (16 precache entries). Wizard tested via piped input (options 2, 3, 5,
  quoted/padded paths, `&` in filenames).

## What Works (verified in Phase 1C)

| Item | State |
|---|---|
| Dexie schema (`version(1)`, 7 stores) | ✅ `settings`, `recents`, `pinned`, `pinOverrides [tag+sheetId]`, `fieldNotes`, `photos`, `customTags`; invalid rows dropped, every repo call returns `RepoResult` |
| Theme persistence | ✅ cold boot `night` → toggle → `day` → reload still `day`, `theme-color #F5F7FA`; clear/import re-hydrate it |
| `includeInactivePins` persistence | ✅ stored in `settings` (default false) |
| Recents & Pinned strip | ✅ `PINNED [PT-104]`, `RECENTS [PV-104, PT-104]`; survives reload; chip tap jumps + opens the card; recents capped at 10 |
| Star toggle | ✅ card + details (`aria-pressed`, `.is-pinned`) |
| Pin override merge | ✅ effective tags = tags.json + customTags + overrides; `tags.json` byte-identical after moves |
| Pin Edit mode | ✅ locked by default/reload/tab/sheet/search; amber banner; arm → move; tap armed pin cancels; `.is-moved`; undo + reset; `Reset pin to default` also in Details |
| Custom tags | ✅ created from an empty tap while unlocked; LOCAL badge on pin/search/asset/card/details; `15 tags from unit-data/tags.json · 1 local · 16 in the register`; delete = two-step cascade |
| Field notes | ✅ explicit Save + `Saved HH:MM`; survives reload; read-only "Source note" kept |
| Photos | ✅ `accept="image/*" capture="environment"`; 640×400 JPEG → thumb 320×200 + full 640×400; thumb via revoked object URL; Lightbox topmost (depth 2→3), Back closes only the Lightbox |
| Settings — offline | ✅ `3/3 sheets downloaded`, counter `3/3 sheets in the offline cache`, `drawings-v1` holds the 3 PNGs; failures get `Retry failed (n)` |
| Settings — storage | ✅ `estimate()` usage/quota, `persisted()`, `Request Persistent Storage` (absent-safe) |
| Settings — backup | ✅ export (format/version/unitCode, 7 stores, JPEG data URLs, 5 s revoke delay); bad JSON + wrong format rejected with no writes; Clear → Merge import restores notes/photos/override/local tag/pinned/theme; survives reload |
| Settings — clear | ✅ two-step; theme returns to night; counts reset to 0 |
| Overflow + invert regression | ✅ `scrollWidth === clientWidth` on Settings / Custom Tag sheet / Details / Lightbox at 393 and 412, zero offenders; image `invert(1) hue-rotate(180deg)`, pin `filter: none` |
| Zero browser key-value storage | ✅ 0 matches in `src/` + `index.html`; `dist` bundle also has 0 `localStorage` references |

Phase 1A/1B items (shell, 4-tab nav, Leaflet viewer, zoom/fit/reset, sheet picker, legend,
3D placeholder, fuzzy search, multi-sheet chooser, ASSETS, interlock modal, Back stack) remain
green — see `phase-1a.md` / `phase-1b.md`.

## What's Left to Build

### Phase 1 polish (optional)
- [x] Resolve `verify:urls` — the two Dexie error-text URLs are pinned in `EXACT_ALLOWLIST`
      (approved 2026-12-27); gate is exit 0.
- [ ] `build.chunkSizeWarningLimit` / Dexie vendor chunk to silence the >500 kB warning
      (user said leave as-is for now).
- [ ] Read-only LOTO/isolation row on the card (data exists, UI deferred).
- [ ] `field-verified` / `modified-in-field` marking UI (`verificationStatus` already modelled).

### Phase 2
- [ ] Generate `public/unit-data/models/unit-dummy.glb` (Y-up, 1 unit = 1 m) with meshes named
      `C_101`, `DECK_03`, `E_102`, `P_101A`, `P_101B`, `V_002A`.
- [ ] Three.js viewer: `GLTFLoader`, `OrbitControls`, deck selector, mesh highlight,
      `LOCATE IN 3D` fly-to (replaces the `PhaseNotice` stub), `Raycaster` pin placement behind
      the same Pin Edit toggle, full dispose-on-unmount.

## Known Issues / Gaps

1. ~~`verify:urls` exits 1~~ — resolved: `https://tinyurl.com/y2uuvskb` and
   `http://bit.ly/2kdckMn` (Dexie's own `MissingAPI` / `PrematureCommit` error text, never
   fetched) are pinned as exact strings in `EXACT_ALLOWLIST`; gate exits 0.
2. **Bundle warning**: `dist/assets/index-*.js` is 592.41 kB (Dexie added ~70 kB); vite warns
   above 500 kB. Build still exits 0.
3. **`models/` is empty** — the 3D tab is a placeholder, nothing fetches the `.glb`.
4. **Synthetic pack lacks `verificationStatus` / `parentTag` / `quickChecks` / `typicalRefs` /
   `section`** — modelled optional and absent-safe (local tags set `source-unverified`).
5. **`scripts/demo.py`** still hardcodes `Path.home() / "Desktop/Ops-companion/public/unit-data"`.
6. **No automated test runner** — verification is build + URL gate + storage grep + SW audit +
   the throw-away `/tmp/ops-harness` headless-Firefox runner (not committed). The real-pack
   toolchain is checked by `04-validate-pack.py` plus the `/tmp/ops-pack-test` procedure
   logged above.
10. **Real-pack `src/` audit (read-only, nothing changed):** `SheetType` is only `pid | plot`
    (`src/types/unitData.ts:12`, `src/lib/sheets.ts:8-10`, `src/App.tsx:103-112`) so any other
    `sheet.type` is invisible in the app; the Sheet Picker groups by optional `section` else
    type (`src/lib/sheets.ts:37-51`), so a 60-sheet pack without `section` is one filterable
    group; `downloadSheets` is sequential with no sheet cap (`src/lib/offlineSheets.ts:36-51`)
    — only the old `drawings-v1 maxEntries: 32` evicted sheets (now 100).
11. **Excel read paths** (`openpyxl`/`pyxlsb`) were not installed in this environment, so the
    `.xlsx`/`.xlsb` branches were only checked for their graceful install-guidance errors; the
    CSV path (and the conversion logic) is fully exercised. Run `scripts/01-setup-env.sh` once
    to install `openpyxl` for real `.xlsx` input.
7. Pins behind the docked card need the card closed or the sheet panned; only the selected pin
   is auto-panned clear.
8. Pins are not keyboard-focusable (map-level hit test); search + ASSETS are the accessible routes.
9. Bare numeric search tokens do not match a longer interlock number (`104` ≠ `I-1040`).

## Deferred / Non-Goals (do not build)

Login, cloud sync, OCR, AR camera overlays, live DCS integration, shift handover logs,
analytics/telemetry.
