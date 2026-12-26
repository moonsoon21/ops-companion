# Progress — Ops Companion

_Last updated: 2026-12-26 (Memory Bank initialization)_

## Overall Status

**Pre-scaffold / Phase 0 complete.** Specification, rules, design mockups, and the synthetic
data pack exist and are committed. **No application code exists yet** — there is no
`package.json`, `vite.config.*`, `tsconfig.json`, `index.html`, or `src/`.

## What Works (verified)

| Item | State |
|---|---|
| `SPEC.md` (v2) | ✅ Complete: purpose, stack, 4-tab shell, core features, pin/edit mode, data contract |
| `.clinerules/` | ✅ 3 rule files (architecture, PWA/storage, 2D-3D conventions) + `memory-bank.md` |
| `.clinerules/hooks/PreToolUse` | ✅ `.clineignore` guard hook (bash + jq + git check-ignore), executable |
| `.clineignore` / `.gitignore` | ✅ Exclude real plant docs, secrets, `backups/`, `node_modules/`, `dist/` |
| `design/*.jpeg` | ✅ 5 mockups: pid, search, details, 3d, assets |
| `public/unit-data/manifest.json` | ✅ 3 sheets (2 PID + 1 PLOT), units, coordinate systems, `SYNTH-Rev0` |
| `public/unit-data/tags.json` | ✅ 15 synthetic tags (13 active, 1 inactive, 1 dismantled) |
| `public/unit-data/interlocks.json` | ✅ 2 interlocks (`I-1040`, `I-2010`) |
| `public/unit-data/legend.json` | ✅ fluids, insulation, ISA prefixes |
| `public/unit-data/drawings/*.png` | ✅ 3 synthetic 4000×2800 sheets (~76–92 KB each) |
| `public/unit-data/demo.py` | ✅ Regenerates the whole pack (python3 + Pillow) |
| Git | ✅ Branch `main`, 1 commit `45235c1`, clean tree |

## What's Left to Build

### Phase 0 → 1 prerequisites (blocking)
- [ ] Install Node.js + npm (missing on this machine) — required before any Vite work.
- [ ] Scaffold Vite + React + TypeScript project in repo root (`index.html`, `src/`, `tsconfig.json`).
- [ ] Add `vite-plugin-pwa`, `leaflet`, `dexie` (or `idb`), `lucide-react`, Tailwind or local CSS vars.

### Phase 1 — daily-use scope
- [ ] TypeScript types mirroring the `unit-data` JSON contract (`src/types/`).
- [ ] Data loader + search index with prefix-insensitive `normalize()`.
- [ ] App shell: fixed top bar (unit badge, offline dot, Day/Night, Settings, search) + 4 tabs.
- [ ] Leaflet `L.CRS.Simple` viewer component: pins, zoom/fit/reset, Invert Sheet (image layer only),
      grouped Sheet Picker, Legend/Line Decoder modal.
- [ ] Locked Pin/Edit toggle: drop/move pins (normalized coords), Undo Last Move, Copy Coords,
      create custom tag, mark `field-verified` / `modified-in-field`.
- [ ] Search drawer + Recent & Pinned chip strip; active-only default with inactive toggle.
- [ ] 3-Second Equipment Card bottom sheet (all sections listed in `productContext.md`).
- [ ] Interlock sheet (Cause → Voting → Actions) from `interlocks.json`.
- [ ] Off-page jump navigation + multi-sheet jump picker.
- [ ] IndexedDB layer (notes, photos, customTags, pin overrides, watch-list, recents).
- [ ] Photo capture + client-side compression (~1200px WebP/JPEG) + full-screen pinch-zoom lightbox.
- [ ] `ASSETS` directory tab grouped by `location.area` with filter chips.
- [ ] `PLOT` tab reusing the PID viewer; graceful placeholder logic.
- [ ] `3D` tab Phase-1 placeholder.
- [ ] Workbox config (raise `maximumFileSizeToCacheInBytes`, runtime cache-first for PNGs)
      + "Download All Sheets Offline" Settings button.
- [ ] JSON/ZIP Backup Export & Import in Settings.
- [ ] Android Back overlay stack (`history.pushState`) in the required order.
- [ ] Safety footer (`Ref: <sourceRev> — Verify in field…`) in cards and settings.
- [ ] Offline/Airplane-Mode verification on a real Android device.

### Phase 2
- [ ] Generate `public/unit-data/models/unit-dummy.glb` (Y-up, 1 unit = 1 m) with meshes named
      `C_101`, `DECK_03`, `E_102`, `P_101A`, `P_101B`, `V_002A`.
- [ ] Three.js viewer: `GLTFLoader`, `OrbitControls`, deck selector, mesh highlight,
      `LOCATE IN 3D` fly-to, `Raycaster` pin placement when unlocked, full dispose-on-unmount.

## Known Issues / Gaps

1. **No Node toolchain installed** → cannot scaffold, install, build, or run anything yet.
2. **`models/` directory is empty** while `manifest.model3d.file` points to
   `models/unit-dummy.glb` with `status: "placeholder"` — the 3D tab must handle the 404.
3. **Spec/mockup filename mismatch**: `SPEC.md` §3 refers to `design/mockup-pid.png` and
   `design/mockup-3d.png`, but the files on disk are `.jpeg` (`mockup-pid.jpeg`, etc.).
4. **`demo.py` is inside `public/unit-data/`** — it will be copied into the build output unless
   moved to e.g. `scripts/`; it also hardcodes a `~/Desktop/...` absolute path.
5. **No `verificationStatus` field in `tags.json`** — the Equipment Card badge must default to
   `source-unverified` and read overrides from IndexedDB.
6. **No user-facing "section" field** — the spec mentions `location.area` / `section`; only
   `location.area` exists in the data, so grouping must use `location.area`.
7. **No `quickChecks`, `parentTag`, or `typicalRefs` fields** in the synthetic pack — the card's
   optional "Related Tags", "Typical Refs & Quick Checks" and `parentTag`/child relations must be
   treated as optional/absent-safe, and may be added to `demo.py` if needed for testing.
8. **Bilingual EN/FR `keywords`** exist only in English in the fixture pack — search must still
   accept and match FR tokens when present.

## Deferred / Non-Goals (do not build)

Login, cloud sync, OCR, AR camera overlays, live DCS integration, shift handover logs,
analytics/telemetry.
