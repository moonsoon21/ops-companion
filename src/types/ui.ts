/**
 * UI-only types (not part of the swappable `unit-data/` JSON contract).
 */

/**
 * A one-shot request to switch sheet and centre/zoom on a pin.
 * `nonce` distinguishes repeated jumps to the same coordinates; the viewer
 * reports it back through `onFocusApplied` so a later remount (ASSETS/3D tab)
 * can never re-jump to an old pin.
 */
export interface FocusRequest {
  sheetId: string
  x: number
  y: number
  nonce: number
}
