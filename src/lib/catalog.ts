import type { TagRecord } from '../types/unitData'

/**
 * Read-only asset categories shared by the Search Drawer filter chips and the
 * ASSETS directory. Categories are mutually exclusive so `ALL` always equals
 * the sum of the buckets.
 */
export type AssetCategory = 'equipment' | 'instrument' | 'valve' | 'psv' | 'interlock'
export type AssetCategoryFilter = 'all' | AssetCategory

export const CATEGORY_ORDER: AssetCategory[] = [
  'equipment',
  'instrument',
  'valve',
  'psv',
  'interlock',
]

export const CATEGORY_LABELS: Record<AssetCategoryFilter, string> = {
  all: 'ALL',
  equipment: 'EQUIPMENT',
  instrument: 'INSTRUMENTS',
  valve: 'VALVES',
  psv: 'PSVs',
  interlock: 'INTERLOCKS',
}

/**
 * PSV wins over valve so a pressure safety valve is never double-counted.
 * Detected from the tag prefix or subtype text — never from hardcoded tag IDs.
 */
export function assetCategory(tag: TagRecord): AssetCategory {
  if (tag.equipmentType === 'interlock') return 'interlock'
  if (tag.equipmentType === 'instrument') return 'instrument'
  if (tag.equipmentType === 'valve') {
    const isPsv = /^psv/i.test(tag.tag ?? '') || /safety\s+relief/i.test(tag.subtype ?? '')
    return isPsv ? 'psv' : 'valve'
  }
  return 'equipment'
}

export function categoryCounts(tags: TagRecord[]): Record<AssetCategoryFilter, number> {
  const counts: Record<AssetCategoryFilter, number> = {
    all: tags.length,
    equipment: 0,
    instrument: 0,
    valve: 0,
    psv: 0,
    interlock: 0,
  }
  for (const tag of tags) counts[assetCategory(tag)] += 1
  return counts
}

export interface StatusCounts {
  active: number
  inactive: number
  dismantled: number
}

export function statusCounts(tags: TagRecord[]): StatusCounts {
  const counts: StatusCounts = { active: 0, inactive: 0, dismantled: 0 }
  for (const tag of tags) {
    if (tag.status === 'inactive') counts.inactive += 1
    else if (tag.status === 'dismantled') counts.dismantled += 1
    else counts.active += 1
  }
  return counts
}

export interface AssetGroup {
  area: string
  tags: TagRecord[]
}

/** Group by `location.area` in first-seen (data-authored) order. */
export function groupAssetsByArea(tags: TagRecord[]): AssetGroup[] {
  const groups = new Map<string, AssetGroup>()
  for (const tag of tags) {
    const area = tag.location?.area?.trim() || 'Unassigned'
    const existing = groups.get(area)
    if (existing) existing.tags.push(tag)
    else groups.set(area, { area, tags: [tag] })
  }
  return [...groups.values()]
}
