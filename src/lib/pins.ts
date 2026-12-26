import type { EquipmentType, TagRecord } from '../types/unitData'

/** A read-only pin placed on the active sheet. */
export interface SheetPin {
  tag: string
  x: number
  y: number
  equipmentType: EquipmentType
}

/**
 * Active tags positioned on `sheetId`.
 *
 * - Default filter is `status === "active"`; `inactive` and `dismantled` tags
 *   stay hidden until an explicit toggle exists (Phase 1B).
 * - Coordinates are read from the `sheets[]` entry that matches `sheetId`
 *   (never `sheets[0]`), because a tag can sit on several sheets.
 */
export function activePinsForSheet(tags: TagRecord[], sheetId: string): SheetPin[] {
  const pins: SheetPin[] = []
  for (const tag of tags) {
    if (tag.status !== 'active') continue
    const ref = tag.sheets?.find(
      (entry) =>
        entry.sheetId === sheetId && Number.isFinite(entry.x) && Number.isFinite(entry.y),
    )
    if (!ref) continue
    pins.push({ tag: tag.tag, x: ref.x, y: ref.y, equipmentType: tag.equipmentType })
  }
  return pins
}
