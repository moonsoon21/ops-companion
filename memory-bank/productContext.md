# Product Context — Ops Companion

## Why This Exists

A process operator on rounds (field/outside operator) needs to answer field questions in
seconds, often with gloves on, often at night or in harsh light, and frequently **without any
network** (plant areas are coverage dead zones; phones are used in airplane-safe conditions).

Typical field questions this app answers:

- "Where exactly is `PT-104` on the sheet, and what deck is it on?"
- "Is `PV-104` fail-open? What's the isolation/drain/vent lineup before I isolate it?"
- "Which interlock trips and with what voting if drum level goes low-low?"
- "What does `2"-SW-2011-SS` mean and what is the fluid/insulation code?"
- "I found a tag that isn't on the drawing — let me pin it and note it myself."

Today that knowledge lives in printed P&IDs, an Excel tag register, and personal memory.
This app compresses all of it into a thumb-driven phone reference that never needs a signal.

## Operator Problems Solved

| Problem | Product Answer |
|---|---|
| Hunting for a tag on a 4000×2800 drawing | Fuzzy search → Equipment Card → `LOCATE IN 3D` / sheet jump with panned pin |
| Paper P&IDs at night / in rain | Invert Sheet toggle for light scans; true-dark UI; Day/Night high-contrast toggle |
| Forgetting the isolation lineup | Read-only LOTO row (upstream/downstream/bypass/drain/vent, `CSO`/`CSC`) |
| Trip logic not understood in the field | Linked interlock sheet: Cause → Voting (e.g. `2oo3`) → Actions |
| Tag register wrong on the floor | Unlock toggle → move pin / create custom tag / mark `field-verified` or `modified-in-field` |
| Notes lost when Chrome site data is cleared | IndexedDB + 1-tap JSON/ZIP backup export & import |
| Broad searches return nothing due to unit prefixes | Prefix-insensitive normalization (`100-`, `10-`, spaces, hyphens stripped) |

## How It Must Behave in the Field

- **One-handed, thumb-zone first.** Primary actions (tab bar, search, sheet picker, card actions)
  sit in the bottom reachable zone. Tap targets ≥44px, glove-friendly spacing.
- **3-second rule.** A tag lookup must never auto-jump on a noisy partial match; typing `104`
  lists `PT-104`, `PV-104`, `PI-104` in a scrollable bottom list and the operator chooses.
- **Night-shift native.** Dark by default, `#0B0F14` cold-boot background to avoid a white flash.
  Day mode is for direct sunlight, not the default.
- **Never destroy field work with a thumb.** Pin/Edit mode is locked behind an explicit toggle;
  destructive actions (photo delete) require confirmation; pin moves are undoable.
- **Safety tone.** The UI is a *reference*, not a control system. Muted `sourceRev` line plus
  `Verify in field for live/PTW/LOTO decisions.` on cards and settings.
- **Trust signals.** `verificationStatus` badge (`source-unverified` | `field-verified` |
  `modified-in-field`) tells the operator how much to trust a record.
- **Hidden by default.** `inactive` and `dismantled` tags stay out of search pins/lists unless
  the operator explicitly toggles them on, so retired equipment never looks live.
- **Offline is the normal case.** No spinner-dead-ends; every drawing is downloadable for
  offline use, and a missing sheet (or missing 3D model) degrades into a graceful placeholder.

## UX Goals

- Cold start → usable sheet in a couple of seconds on a mid-range Android device.
- One thumb can reach every primary control at 393–412px portrait width.
- Overlays are predictable: Android Back unwinds Lightbox → Interlock Sheet → Equipment Card →
  Search Drawer, and only then leaves the app.
- No dead ends: empty states for missing plot sheet, missing 3D model, no search results, and
  no field notes yet.
