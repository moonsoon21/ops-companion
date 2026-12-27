import type { Sheet, SheetType } from '../types/unitData'

const TYPE_LABELS: Record<SheetType, string> = {
  pid: 'P&ID Sheets',
  plot: 'Plot Plan',
}

export function sheetsOfType(sheets: Sheet[], type: SheetType): Sheet[] {
  return sheets.filter((sheet) => sheet.type === type)
}

export function sheetById(sheets: Sheet[], id: string): Sheet | null {
  return sheets.find((sheet) => sheet.id === id) ?? null
}

/** Which bottom tab hosts a sheet: P&ID sheets on `pid`, plot sheets on `plot`. */
export function sheetTabFor(sheet: Sheet): SheetType {
  return sheet.type === 'plot' ? 'plot' : 'pid'
}

/** `SYN-PID-001: Crude Overhead & Column C-101` — picker label (title kept as authored). */
export function sheetPickerLabel(sheet: Sheet): string {
  const title = sheet.title.replace(/\s*\(Synthetic\)\s*$/i, '').trim()
  return title ? `${sheet.id}: ${title}` : sheet.id
}

export interface SheetGroup {
  key: string
  label: string
  sheets: Sheet[]
}

/**
 * Group sheets for the Sheet Picker. Uses the optional v2 `section` field when
 * present (absent-safe) and otherwise falls back to the sheet type.
 */
export function groupSheets(sheets: Sheet[]): SheetGroup[] {
  const groups = new Map<string, SheetGroup>()
  for (const sheet of sheets) {
    const section = sheet.section?.trim()
    const key = section || sheet.type
    const label = section || TYPE_LABELS[sheet.type]
    const existing = groups.get(key)
    if (existing) {
      existing.sheets.push(sheet)
    } else {
      groups.set(key, { key, label, sheets: [sheet] })
    }
  }
  return [...groups.values()]
}

function normalizeQuery(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '')
}

/** Local, prefix-insensitive filter over sheet id + title (used inside the picker). */
export function filterSheets(sheets: Sheet[], query: string): Sheet[] {
  const q = normalizeQuery(query)
  if (!q) return sheets
  return sheets.filter((sheet) => {
    const id = normalizeQuery(sheet.id)
    const title = normalizeQuery(sheet.title)
    return id.includes(q) || title.includes(q) || id.replace(/^\d+/, '').includes(q)
  })
}
