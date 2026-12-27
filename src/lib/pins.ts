import type { EquipmentType, TagRecord, TagStatus } from '../types/unitData'

/** A read-only pin placed on the active sheet. */
export interface SheetPin {
  tag: string
  x: number
  y: number
  equipmentType: EquipmentType
  status: TagStatus
}

export interface PinOptions {
  /** Off by default — `inactive` / `dismantled` pins need an explicit toggle. */
  includeInactive?: boolean
}

/**
 * Tags positioned on `sheetId`.
 *
 * - Default filter is `status === "active"`; `inactive` and `dismantled` tags
 *   stay hidden until the viewer's "show inactive" toggle is switched on.
 * - Coordinates are read from the `sheets[]` entry that matches `sheetId`
 *   (never `sheets[0]`), because a tag can sit on several sheets.
 */
export function pinsForSheet(
  tags: TagRecord[],
  sheetId: string,
  options: PinOptions = {},
): SheetPin[] {
  const includeInactive = options.includeInactive ?? false
  const pins: SheetPin[] = []
  for (const tag of tags) {
    if (!includeInactive && tag.status !== 'active') continue
    const ref = tag.sheets?.find(
      (entry) =>
        entry.sheetId === sheetId && Number.isFinite(entry.x) && Number.isFinite(entry.y),
    )
    if (!ref) continue
    pins.push({
      tag: tag.tag,
      x: ref.x,
      y: ref.y,
      equipmentType: tag.equipmentType,
      status: tag.status,
    })
  }
  return pins
}
