import Dexie, { type Table } from 'dexie'
import type { EquipmentType, TagStatus, ThemeMode } from '../types/unitData'

/**
 * Local user data — the only IndexedDB database in the app.
 *
 * `public/unit-data/*.json` stays read-only; everything an operator creates
 * lives in these 7 stores (explicit `version(1)`):
 *
 *   settings      key-value (theme, includeInactivePins, …)
 *   recents       tag → lastViewedAt (capped at RECENTS_LIMIT)
 *   pinned        tag → pinnedAt (user watch-list / bookmarks)
 *   pinOverrides  [tag+sheetId] → overridden normalized [0..1] x/y
 *   fieldNotes    tag → personal note text (never mutates tags.json)
 *   photos        id → compressed JPEG blob + thumbnail + caption
 *   customTags    tag → user-added local tag, always `local: true`
 *
 * Browser synchronous key-value storage is never used for user data
 * (.clinerules/02-pwa-and-storage.md) — everything goes through Dexie.
 */
export const DB_NAME = 'ops-companion'
export const RECENTS_LIMIT = 10

export interface SettingRow {
  key: string
  value: unknown
}

export interface RecentRow {
  tag: string
  lastViewedAt: number
}

export interface PinnedRow {
  tag: string
  pinnedAt: number
}

export interface PinOverrideRow {
  tag: string
  sheetId: string
  x: number
  y: number
  updatedAt: number
}

export interface FieldNoteRow {
  tag: string
  note: string
  updatedAt: number
}

export interface PhotoRow {
  id: string
  tag: string
  /** Compressed JPEG, ≤1280px max edge. */
  blob: Blob
  /** Small JPEG (~320px) for the thumbnail grid. */
  thumb: Blob | null
  width: number
  height: number
  caption: string
  createdAt: number
}

export interface CustomTagRow {
  tag: string
  description: string
  equipmentType: EquipmentType
  status: TagStatus
  sheetId: string
  /** Normalized [0.0–1.0] top-left-origin placement on `sheetId`. */
  x: number
  y: number
  loop: string | null
  service: string | null
  lineNumber: string | null
  createdAt: number
  updatedAt: number
  /** Always true — a local tag can never be mistaken for a tags.json record. */
  local: true
}

export interface OpsSettings {
  theme: ThemeMode
  includeInactivePins: boolean
}

/** Night is the cold-boot default; nothing is written until the operator changes it. */
export const DEFAULT_SETTINGS: OpsSettings = {
  theme: 'night',
  includeInactivePins: false,
}

export class OpsDatabase extends Dexie {
  // Declared for typing only — Dexie assigns these table instances when
  // `version(1).stores(...)` is called in the constructor.
  settings!: Table<SettingRow, string>
  recents!: Table<RecentRow, string>
  pinned!: Table<PinnedRow, string>
  pinOverrides!: Table<PinOverrideRow, [string, string]>
  fieldNotes!: Table<FieldNoteRow, string>
  photos!: Table<PhotoRow, string>
  customTags!: Table<CustomTagRow, string>

  constructor() {
    super(DB_NAME)
    this.version(1).stores({
      settings: 'key',
      recents: 'tag, lastViewedAt',
      pinned: 'tag, pinnedAt',
      pinOverrides: '[tag+sheetId], tag, sheetId, updatedAt',
      fieldNotes: 'tag, updatedAt',
      photos: 'id, tag, createdAt',
      customTags: 'tag, createdAt',
    })
    this.on('blocked', () => {
      console.warn('[opsDb] Another tab is holding an older database version open.')
    })
  }
}

export type DbStatus = 'ready' | 'unavailable' | 'error'

let instance: OpsDatabase | null = null

/** Lazily constructed so a browser without IndexedDB never crashes at import time. */
export function getDb(): OpsDatabase {
  if (instance) return instance
  if (typeof indexedDB === 'undefined') {
    throw new Error('IndexedDB is not available in this browser.')
  }
  instance = new OpsDatabase()
  return instance
}

/** Readable, actionable message for any IndexedDB failure (quota, private mode, …). */
export function describeDbError(error: unknown): string {
  if (error instanceof Error) {
    const name = error.name || ''
    const raw = error.message || name
    if (name === 'QuotaExceededError') {
      return 'Device storage is full — export a backup, then delete some photos.'
    }
    if (name === 'MissingAPIError' || name === 'InvalidStateError') {
      return 'Local storage is unavailable (private browsing?) — notes and photos cannot be saved.'
    }
    if (name === 'VersionError' || name === 'DatabaseClosedError' || name === 'AbortError') {
      return 'The local database could not be opened — close other tabs and reload.'
    }
    if (name === 'ConstraintError') {
      return 'That record already exists locally.'
    }
    if (name === 'BlockedError') {
      return 'Another tab is blocking the local database — close it and reload.'
    }
    return raw || 'Local storage failed.'
  }
  return typeof error === 'string' && error.length > 0 ? error : 'Local storage failed.'
}

export interface DbOpenResult {
  status: DbStatus
  message: string | null
}

/** Open (or create) the database. Never throws — the shell must keep working. */
export async function openDb(): Promise<DbOpenResult> {
  try {
    const db = getDb()
    await db.open()
    return { status: 'ready', message: null }
  } catch (error) {
    const unavailable = typeof indexedDB === 'undefined'
    return { status: unavailable ? 'unavailable' : 'error', message: describeDbError(error) }
  }
}
