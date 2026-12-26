# Active Context — Ops Companion

_Updated: 2026-12-26_

## Current Focus

**Memory Bank initialization just completed.** The repo is at Phase 0 → Phase 1 boundary:
all documentation and synthetic data are in place, but the Vite/React project has not been
scaffolded yet. The immediate next move is toolchain setup, then scaffolding.

## Recent Changes (this session)

- Created `memory-bank/` with the six core files:
  `projectbrief.md`, `productContext.md`, `systemPatterns.md`, `techContext.md`,
  `activeContext.md`, `progress.md`.
- Inspected and cross-referenced: `SPEC.md` (v2), all `.clinerules/*.md`,
  `.clinerules/hooks/PreToolUse`, `.clineignore`, `.gitignore`, `design/*.jpeg`,
  and the whole `public/unit-data/` pack (`manifest.json`, `tags.json`, `interlocks.json`,
  `legend.json`, `demo.py`, 3 drawings).
- Verified environment gaps: **node/npm/npx/pnpm/yarn all absent**; `python3` present.
- Confirmed repo has no `package.json`, `vite.config.*`, `tsconfig.json`, `index.html`,
  or `src/`; git tree clean at commit `45235c1` on `main`.

## Decisions Made (carried in from spec/rules)

- Persist 2D positions as normalized `[0.0–1.0]` top-left-origin coords only — never pixels.
- Invert Sheet filter is scoped to the drawing image layer only.
- Pin/Edit mode is gated behind one explicit lock toggle.
- User data (notes, photos, custom tags, overrides, watch-list) goes to IndexedDB only;
  JSON in `public/unit-data/` is read-only reference data.
- Search never auto-jumps; it renders a scrollable list, defaulting to `status === "active"`.
- `3D` is a graceful placeholder until Phase 2; `PLOT` reuses the PID viewer and also
  degrades gracefully.
- Zero-CDN: no external fonts/icons/CDNs/telemetry anywhere.

## Next Concrete Steps

1. **Install Node.js + npm** (e.g. `sudo apt install nodejs npm`, or nvm) — hard blocker.
2. Scaffold the project at repo root: Vite + React + TypeScript, then add `leaflet`,
   `dexie` (or `idb`), `lucide-react`, `vite-plugin-pwa`, plus Tailwind or a local CSS
   custom-property theme with `#0B0F14` background and a dark-default palette.
3. Create `src/types/` mirroring the 21-key tag schema, interlock, legend, and manifest
   (see `techContext.md` → Schema Reference).
4. Build the data loader + `normalize()` search index; validate against the fixture matrix
   (`104` → PT-104/PV-104/PI-104, `I-2010` letter-I, `TI-105` `"HOLD"`, `P-009A` with no sheets).
5. Build the shell (top bar + 4 tabs) and the Leaflet PID viewer with pins + Invert Sheet.
6. Add Equipment Card bottom sheet, then IndexedDB notes/photos, then PWA caching + backup.
7. Defer Three.js to Phase 2 and generate `models/unit-dummy.glb` at that time.

## Open Questions to Confirm with the User

1. **Storage library**: `Dexie` or `idb`? (Spec allows either; pick one before `src/db/` exists.)
2. **Styling**: Tailwind CSS or hand-written local CSS custom properties?
3. **Node toolchain**: system package (`apt`) or version manager (nvm)? Also confirm the target
   Node LTS version so the Memory Bank records it.
4. **`demo.py` placement**: move it out of `public/unit-data/` (e.g. `scripts/`) so it isn't
   shipped in the build output, and de-hardcode its `~/Desktop/...` path?
5. **Extra fixture fields**: should `demo.py` be extended with `verificationStatus`,
   `quickChecks`, `parentTag`, and FR keywords so the optional card sections can be exercised?
6. **Mockup source of truth**: `design/mockup-*.jpeg` are the only mockups present — confirm
   they are the layout reference (spec text cites `.png` names).

## Working Notes for the Next Session

- Read all six `memory-bank/` files first, then `SPEC.md` if verifying detail.
- Do not touch `.clineignore`-matched paths; the PreToolUse hook will block them.
- `public/unit-data/demo.py` rewrites the JSON + PNGs from a fixed absolute path — treat it as
  the authoring tool for the synthetic pack, not runtime code.
- Sheet sizes are 4000×2800 in `manifest.json`; Leaflet bounds must derive from those values.
- `manifest.sheets[].type` (`pid` | `plot`) is the only selector distinguishing P&ID vs PLOT tabs.
