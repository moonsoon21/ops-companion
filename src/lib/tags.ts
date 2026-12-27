import type { Manifest, Sheet, SheetRef, TagRecord } from '../types/unitData'
import { normalRangeText } from './alarms'

export function findTag(tags: TagRecord[], tagId: string): TagRecord | null {
  return tags.find((tag) => tag.tag === tagId) ?? null
}

/** The `sheets[]` entry for `sheetId`, only when its normalized coords are finite. */
export function tagSheetRef(tag: TagRecord, sheetId: string): SheetRef | null {
  const ref = tag.sheets?.find((entry) => entry.sheetId === sheetId)
  if (!ref || !Number.isFinite(ref.x) || !Number.isFinite(ref.y)) return null
  return ref
}

export interface TagSheetEntry {
  sheet: Sheet
  ref: SheetRef
}

/** Resolved sheet records for a tag; sheet IDs missing from the manifest are dropped. */
export function tagSheetEntries(tag: TagRecord, manifest: Manifest): TagSheetEntry[] {
  const entries: TagSheetEntry[] = []
  for (const ref of tag.sheets ?? []) {
    if (!Number.isFinite(ref.x) || !Number.isFinite(ref.y)) continue
    const sheet = manifest.sheets.find((item) => item.id === ref.sheetId)
    if (sheet) entries.push({ sheet, ref })
  }
  return entries
}

export function primarySheetEntry(tag: TagRecord, manifest: Manifest): TagSheetEntry | null {
  return tagSheetEntries(tag, manifest)[0] ?? null
}

export function tagSheetIds(tag: TagRecord): string[] {
  return (tag.sheets ?? []).map((ref) => ref.sheetId)
}

/** `PT` for `PT-104` — used for the circular prefix avatar. */
export function tagPrefix(tag: TagRecord): string {
  const id = (tag.tag ?? '').trim()
  const [prefix] = id.split('-')
  return prefix && prefix.length <= 4 ? prefix : id.slice(0, 3)
}

export function formatCoords(coords: readonly number[] | null | undefined): string | null {
  if (!coords || coords.length === 0) return null
  if (!coords.every((value) => typeof value === 'number' && Number.isFinite(value))) return null
  return `[${coords
    .map((value) => (Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100)))
    .join(', ')}]`
}

/**
 * One-line meta for an ASSETS directory row, in the mockup's order:
 * loop → normal range → service (when there is neither) → line → elevation.
 */
export function assetMetaBits(tag: TagRecord): string[] {
  const bits: string[] = []
  if (tag.loop) bits.push(`Loop: ${tag.loop}`)
  const range = normalRangeText(tag)
  if (range) bits.push(range)
  if (tag.service && !tag.loop && !tag.normalRange) bits.push(`Service: ${tag.service}`)
  if (tag.lineNumber) bits.push(tag.lineNumber)
  if (tag.location?.elevation) bits.push(`Elev: ${tag.location.elevation}`)
  return bits
}
