import type { Sheet } from '../types/unitData'

/**
 * Coordinate contract (see .clinerules/03-2d-3d-conventions.md):
 *  - Persisted/JSON coordinates are normalized [0.0–1.0] with a TOP-LEFT origin.
 *  - Leaflet `L.CRS.Simple` is y-up, so image pixels map to
 *    `[[0, 0], [height, width]]` and the image's top-left corner sits at
 *    latlng `[height, 0]`.
 */

export type SheetSize = Pick<Sheet, 'width' | 'height'>

/** Pixel-space bounds of the sheet image: `[[0, 0], [height, width]]`. */
export function sheetBounds(sheet: SheetSize): [[number, number], [number, number]] {
  return [
    [0, 0],
    [sheet.height, sheet.width],
  ]
}

/** Normalized top-left-origin [0..1] → CRS.Simple `{ lat, lng }`. */
export function normToLatLng(nx: number, ny: number, sheet: SheetSize): { lat: number; lng: number } {
  return {
    lat: (1 - ny) * sheet.height,
    lng: nx * sheet.width,
  }
}

/** CRS.Simple `{ lat, lng }` → normalized top-left-origin [0..1]. */
export function latLngToNorm(lat: number, lng: number, sheet: SheetSize): { x: number; y: number } {
  return {
    x: lng / sheet.width,
    y: 1 - lat / sheet.height,
  }
}
