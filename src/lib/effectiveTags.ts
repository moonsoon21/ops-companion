/**
 * Effective tag list = read-only `tags.json` records + local custom tags +
 * field pin overrides, merged at read time. `tags.json` is never mutated and no
 * override is ever written back into it.
 */
import type { CustomTagRow, PinOverrideRow } from '../db/opsDb'
import type { TagRecord } from '../types/unitData'

/** Composite key matching the `pinOverrides` primary key `[tag+sheetId]`. */
export function overrideKey(tag: string, sheetId: string): string {
  return `${tag}|${sheetId}`
}

/** Tag IDs on custom tags: trimmed, upper-case, whitespace collapsed to `-`. */
export function normalizeCustomTagId(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '-').slice(0, 32)
}

function orNull(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

/**
 * Expand a `customTags` row into a fully absent-safe TagRecord so every
 * existing consumer (search, ASSETS, pins, card, details) works unchanged.
 */
export function customTagToRecord(row: CustomTagRow): TagRecord {
  return {
    tag: row.tag,
    altTags: [],
    description: row.description,
    equipmentType: row.equipmentType,
    subtype: 'Local tag',
    status: row.status,
    loop: orNull(row.loop),
    keywords: [],
    service: orNull(row.service),
    lineNumber: orNull(row.lineNumber),
    hazards: [],
    normalRange: null,
    alarms: { LL: null, L: null, H: null, HH: null },
    interlocks: [],
    failAction: null,
    location: null,
    sheets: [{ sheetId: row.sheetId, x: row.x, y: row.y }],
    offPageLinks: [],
    isolation: null,
    sourceRev: 'LOCAL',
    fieldNotes: null,
    verificationStatus: 'source-unverified',
  }
}

export interface EffectiveTags {
  tags: TagRecord[]
  /** Tag IDs that exist only in IndexedDB — every surface badges these LOCAL. */
  localTagIds: Set<string>
  /** `${tag}|${sheetId}` keys whose pin sits at a field-overridden position. */
  overriddenKeys: Set<string>
}

export function buildEffectiveTags(
  baseTags: TagRecord[],
  customRows: CustomTagRow[],
  overrides: PinOverrideRow[],
): EffectiveTags {
  const baseIds = new Set(baseTags.map((tag) => tag.tag))
  // An official tags.json record always wins over a local tag with the same id.
  const localRows = customRows.filter((row) => !baseIds.has(row.tag))
  const localTagIds = new Set(localRows.map((row) => row.tag))

  const overrideMap = new Map<string, { x: number; y: number }>()
  for (const row of overrides) {
    if (!Number.isFinite(row.x) || !Number.isFinite(row.y)) continue
    overrideMap.set(overrideKey(row.tag, row.sheetId), { x: row.x, y: row.y })
  }

  const overriddenKeys = new Set<string>()

  const applyOverrides = (tag: TagRecord): TagRecord => {
    const sheets = tag.sheets ?? []
    if (sheets.length === 0) return tag
    let changed = false
    const nextSheets = sheets.map((ref) => {
      const key = overrideKey(tag.tag, ref.sheetId)
      const override = overrideMap.get(key)
      if (!override) return ref
      changed = true
      overriddenKeys.add(key)
      return { ...ref, x: override.x, y: override.y }
    })
    return changed ? { ...tag, sheets: nextSheets } : tag
  }

  const tags = [...baseTags, ...localRows.map(customTagToRecord)].map(applyOverrides)
  return { tags, localTagIds, overriddenKeys }
}
