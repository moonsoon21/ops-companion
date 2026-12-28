# Real-Data Runbook — Ops Companion

Cheat sheet for turning a local plant PDF + tag register into a phone build.
Everything runs offline on your PC; the app stays zero-CDN. Real data never
enters Git: it lives in the ignored folders (`public/real-unit-data/`,
`~/Documents/unit10-private/`, `backups/`) and the ignored `dist/` build.

Start the wizard from the repo root:

```bash
scripts/pack-wizard.sh
```

## Wizard menu 1 → 9

| # | Menu item | What you provide | What it does |
|---|-----------|------------------|--------------|
| 1 | Check tools & venv | nothing | Verifies `pdftoppm`, `pdfinfo`, `python3`, `node`, `npm`, `adb` (optional `pngquant`), prints the exact `apt-get` line if something is missing, creates `~/Documents/unit10-private/.venv` with `openpyxl` only (add `--with-xlsb` for `.xlsb`). CSV input needs no pip packages. |
| 2 | Rasterize PDF | PDF path (drag & drop is fine, spaces/`&` OK) | `pdftoppm -png -scale-to 3500 -f/-l` → `public/real-unit-data/drawings/<prefix>-NN.png`; reads exact IHDR width/height; writes/updates a starter `manifest.json`; warns about PNGs > 5 MB (suggests `pngquant`) and about exceeding `drawings-v1 maxEntries` (100). Use `--sheet-type plot` for a plot plan PDF. |
| 3 | Inspect / map spreadsheet | CSV / XLSX / XLSB | `--inspect` prints **only** sheet names, row counts and column headers. `--init-map` writes an editable `mapping.json` in `~/Documents/unit10-private/` with EN/FR header auto-detection (`tag`/`repere`, `description`/`designation`, `line`/`ligne`, `loop`/`boucle`, `service`/`fluide`, `sheet`/`plan`/`folio`, `ll`/`l`/`h`/`hh`, …). Edit it to correct any column. |
| 4 | Convert + validate | spreadsheet, `mapping.json`, drawings dir, pack dir | Writes the 4 JSON files (`manifest.json`, `tags.json`, `interlocks.json`, `legend.json`) matching `src/types/unitData.ts`. Pins are **staged** in wrapped columns inside `[0.04, 0.96]` — you place them visually later. Unpinned tags get `sheets: []`. IDs/loops/lines stay strings (`0104` kept, no `104.0`), blanks/`NaN`/`NaT` become `null`, `"HOLD"` alarms are preserved, 3D fields are `null`. Then runs `04-validate-pack.py`. |
| 5 | Validate pack | pack dir | `04-validate-pack.py` (stdlib only): manifest fields, unique sheet IDs, `type` ∈ `pid|plot`, normalized `drawings/*.png` paths without traversal, PNG magic + IHDR vs manifest `(w,h)`, sheet count ≤ `maxEntries`, unique tags, finite non-bool coords in `[0,1]`, sheet/interlock refs, JSON size ≤ `maximumFileSizeToCacheInBytes`, stray-file and >5 MB warnings. `PASS` = exit 0. Add `--verbose` locally to see offending tag IDs. |
| 6 | Build real `dist/` | pack dir | Aborts if `public/unit-data` is dirty, validates first, snapshots the demo pack, copies **only** the 4 JSON files + `drawings/*.png` (+ `models/*.glb` if present), runs `npm run build`, audits `dist/sw.js` (0 drawings precached, `drawings-v1` maxEntries ≥ sheet count, no duplicate precache entries), then restores the demo pack via EXIT/INT/TERM traps. **Keep Cline closed from here until step 9.** |
| 7 | Deploy to phone | USB phone | `adb devices` check with clear guidance for empty / unauthorized / no-permissions / offline devices, `adb reverse tcp:4173 tcp:4173`, then `npm run preview -- --port 4173 --strictPort`. On the phone: open Chrome → `localhost:4173`. Ctrl+C stops the preview cleanly. |
| 8 | Merge pin overrides | exported backup JSON | `05-merge-pin-overrides.py` validates the backup (`ops-companion-backup` v1), copies the original `tags.json` to `backups/tags-<timestamp>.json` (outside the pack), writes `pinOverrides` back into `tags.json` without touching any other field, reports `applied` / `appended_sheet_entries` / `skipped_local` / `unknown_tags`, optionally promotes `customTags` (`--promote-custom-tags`, off by default → `source-unverified`), then re-validates. |
| 9 | Clean real dist/ | confirm | `07-deploy-phone.sh --clean-dist --rebuild-demo`: deletes the real `dist/`, verifies the demo pack is restored, and rebuilds `dist/` from the synthetic pack. **Run this before reopening Cline.** |

## Typical flow

1. Menu **1** once per machine.
2. Menu **2** for each revised PDF → PNGs + starter `manifest.json` (edit `unitName` / `unitCode` / `sourceRev` there, or in `mapping.json` before the first conversion).
3. Menu **3** → `--inspect`, then `mapping.json`; edit the mapping.
4. Menu **4** → JSON pack + automatic validation (menu **5** to re-check after edits).
5. Menu **6** with Cline closed → real `dist/`.
6. Menu **7** → install/open on the phone, unlock Pin mode and place pins visually, add notes/photos/custom tags.
7. Export a backup from Settings in the app, then menu **8** to merge those pin coordinates back into `tags.json` (dry-run first).
8. Repeat 6 → 7 → 8 as needed. Finish with menu **9**.

## Updating a revised drawing (CacheFirst cache)

`drawings/*.png` is served by the `drawings-v1` runtime cache (CacheFirst), so a
changed PNG with the **same URL** would keep showing the old copy on a phone
that already cached it. Include the revision in the PNG filename:

1. Rasterize to a new prefix, e.g. `--prefix PID-10-R1` → `PID-10-R1-01.png`.
2. Update the matching `manifest.sheets[]` entry: keep `id` the same as before
   (so tag `sheets[].sheetId` refs stay valid) and point `file` to
   `drawings/PID-10-R1-01.png` with the new `width`/`height` (menu 2 with
   `--manifest` updates `file`/`width`/`height` when the sheet ID matches the
   filename stem; menu 3 re-syncs dimensions from the PNGs in `drawings/`).
3. Delete the superseded PNG from `drawings/` so the pack stays clean (validator
   warns about unreferenced PNGs).
4. Re-validate (menu 5), rebuild (menu 6), deploy (menu 7). The new filename is
   a new cache key, so the phone fetches the revision on first view; the old
   entry ages out of the cache.

## Moving from the demo pack to the real pack (clear Chrome site data once)

The demo pack and the real pack share the same origin (`localhost:4173`) and the
same IndexedDB database (`ops-companion`), and the `drawings-v1` cache can still
hold synthetic sheets. Do this **once**, the first time you deploy a real pack:

1. On the phone: Chrome → site settings for the app origin → **Clear & reset**
   (clears IndexedDB notes/pins/custom tags, Cache Storage incl. old demo
   drawings, and the service worker).
2. Reopen the installed app / `localhost:4173` from USB (menu 7), let it register
   the new service worker, then use **Download All Sheets Offline** in Settings
   if you want every sheet cached immediately.

If you previously added real notes/photos you want to keep, export a backup in
the app first; menu 8 can bring pin overrides (and optionally custom tags) back
into `tags.json` for the next build.

## Safety reminders

- Never commit `public/real-unit-data/`, `backups/`, `*.pdf`, `*.xlsx`, `*.xlsb`,
  `*.csv`, or `.env*` (all ignored in `.gitignore` and `.clineignore`).
- `dist/` is ignored too — but it still contains the real pack after menu 6, so:
  **close Cline → menu 6 → menu 7 → menu 9** before reopening Cline.
- `backups/` holds timestamped copies of `tags.json`; keep it out of Git.
- The validation summary never prints tag IDs or descriptions unless you pass
  `--verbose` yourself.
