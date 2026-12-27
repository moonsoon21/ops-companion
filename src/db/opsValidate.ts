import {
  DEFAULT_SETTINGS,
  type CustomTagRow,
  type FieldNoteRow,
  type OpsSettings,
  type PinOverrideRow,
  type PinnedRow,
  type RecentRow,
  type SettingRow,
} from './opsDb'
import type { EquipmentType, TagStatus } from '../types/unitData'

/** MIME types an imported photo blob may carry — never SVG/HTML. */
export const ALLOWED_PHOTO_MIMES = ['image/jpeg', 'image/png', 'image/webp'] as const

const EQUIPMENT_TYPES: EquipmentType[] = ['equipment', 'instrument', 'valve', 'interlock']
const TAG_STATUSES: TagStatus[] = ['active', 'inactive', 'dismantled']

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Normalized top-left-origin coordinate: finite and inside [0, 1]. */
export function isValidCoord(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1
}

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

export function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

export function isEquipmentType(value: unknown): value is EquipmentType {
  return typeof value === 'string' && (EQUIPMENT_TYPES as string[]).includes(value)
}

export function isTagStatus(value: unknown): value is TagStatus {
  return typeof value === 'string' && (TAG_STATUSES as string[]).includes(value)
}

export function isAllowedPhotoMime(value: unknown): boolean {
  return (
    typeof value === 'string' &&
    (ALLOWED_PHOTO_MIMES as readonly string[]).includes(value.toLowerCase())
  )
}

export function isValidOverride(row: PinOverrideRow): boolean {
  return (
    isNonEmptyString(row.tag) &&
    isNonEmptyString(row.sheetId) &&
    isValidCoord(row.x) &&
    isValidCoord(row.y) &&
    isFiniteNumber(row.updatedAt)
  )
}

export function isValidRecent(row: RecentRow): boolean {
  return isNonEmptyString(row.tag) && isFiniteNumber(row.lastViewedAt)
}

export function isValidPinned(row: PinnedRow): boolean {
  return isNonEmptyString(row.tag) && isFiniteNumber(row.pinnedAt)
}

export function isValidFieldNote(row: FieldNoteRow): boolean {
  return isNonEmptyString(row.tag) && isNonEmptyString(row.note) && isFiniteNumber(row.updatedAt)
}

export function isValidCustomTag(row: CustomTagRow): boolean {
  return (
    isNonEmptyString(row.tag) &&
    isNonEmptyString(row.description) &&
    isEquipmentType(row.equipmentType) &&
    isTagStatus(row.status) &&
    isNonEmptyString(row.sheetId) &&
    isValidCoord(row.x) &&
    isValidCoord(row.y) &&
    isFiniteNumber(row.createdAt) &&
    isFiniteNumber(row.updatedAt)
  )
}

/** Known settings keys only; unknown / malformed rows fall back to defaults. */
export function parseSettingsRows(rows: SettingRow[]): OpsSettings {
  const settings: OpsSettings = { ...DEFAULT_SETTINGS }
  for (const row of rows) {
    if (!isRecord(row)) continue
    if (row.key === 'theme' && (row.value === 'night' || row.value === 'day')) {
      settings.theme = row.value
    }
    if (row.key === 'includeInactivePins' && typeof row.value === 'boolean') {
      settings.includeInactivePins = row.value
    }
  }
  return settings
}

export function sortRecents(rows: RecentRow[]): RecentRow[] {
  return [...rows].sort(
    (a, b) => b.lastViewedAt - a.lastViewedAt || a.tag.localeCompare(b.tag),
  )
}
