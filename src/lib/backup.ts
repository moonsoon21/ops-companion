/**
 * 1-tap JSON backup: one versioned file carrying all 7 Dexie stores.
 * Photos are base64 data URLs on disk and are decoded back to Blobs BEFORE any
 * write transaction so a transaction can never commit early or stay partial.
 */
import {
  RECENTS_LIMIT,
  describeDbError,
  getDb,
  type CustomTagRow,
  type FieldNoteRow,
  type PhotoRow,
  type PinOverrideRow,
  type PinnedRow,
  type RecentRow,
  type SettingRow,
} from '../db/opsDb'
import {
  isAllowedPhotoMime,
  isEquipmentType,
  isFiniteNumber,
  isNonEmptyString,
  isRecord,
  isTagStatus,
  isValidCoord,
  sortRecents,
} from '../db/opsValidate'
import { blobToDataUrl } from './photos'

export const BACKUP_FORMAT = 'ops-companion-backup'
export const BACKUP_VERSION = 1

export interface BackupMeta {
  unitCode: string | null
  unitName: string | null
  sourceRev: string | null
}

export interface BackupPhoto {
  id: string
  tag: string
  /** Data URL — image/jpeg, image/png or image/webp. */
  blob: string
  thumb: string | null
  width: number
  height: number
  caption: string
  createdAt: number
}

export interface BackupData {
  settings: SettingRow[]
  recents: RecentRow[]
  pinned: PinnedRow[]
  pinOverrides: PinOverrideRow[]
  fieldNotes: FieldNoteRow[]
  photos: BackupPhoto[]
  customTags: CustomTagRow[]
}

export interface BackupFile extends BackupMeta {
  format: typeof BACKUP_FORMAT
  version: typeof BACKUP_VERSION
  exportedAt: string
  data: BackupData
}

export type BackupResult<T> = { ok: true; value: T } | { ok: false; error: string }

/** Snapshot of all 7 stores, with every photo converted to a base64 data URL. */
export async function createBackup(meta: BackupMeta): Promise<BackupResult<BackupFile>> {
  try {
    const db = getDb()
    await db.open()
    const [settings, recents, pinned, pinOverrides, fieldNotes, photoRows, customTags] =
      await Promise.all([
        db.settings.toArray(),
        db.recents.toArray(),
        db.pinned.toArray(),
        db.pinOverrides.toArray(),
        db.fieldNotes.toArray(),
        db.photos.toArray(),
        db.customTags.toArray(),
      ])

    const photos: BackupPhoto[] = []
    for (const photo of photoRows) {
      photos.push({
        id: photo.id,
        tag: photo.tag,
        blob: await blobToDataUrl(photo.blob),
        thumb: photo.thumb ? await blobToDataUrl(photo.thumb) : null,
        width: photo.width,
        height: photo.height,
        caption: photo.caption,
        createdAt: photo.createdAt,
      })
    }

    return {
      ok: true,
      value: {
        format: BACKUP_FORMAT,
        version: BACKUP_VERSION,
        exportedAt: new Date().toISOString(),
        unitCode: meta.unitCode,
        unitName: meta.unitName,
        sourceRev: meta.sourceRev,
        data: { settings, recents, pinned, pinOverrides, fieldNotes, photos, customTags },
      },
    }
  } catch (error) {
    console.warn('[backup] export failed', error)
    return { ok: false, error: describeDbError(error) }
  }
}

export interface DecodedImageData {
  mime: string
  /** Backed by a plain ArrayBuffer so it is a valid BlobPart. */
  bytes: Uint8Array<ArrayBuffer>
}

/** `data:<mime>;base64,…` → bytes, only for the allowlisted image MIME types. */
export function decodeBase64DataUrl(dataUrl: unknown): DecodedImageData | null {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) return null
  const marker = ';base64,'
  const markerIndex = dataUrl.indexOf(marker)
  if (markerIndex <= 'data:'.length) return null
  const mime = dataUrl.slice('data:'.length, markerIndex).trim().toLowerCase()
  if (!isAllowedPhotoMime(mime)) return null
  const payload = dataUrl.slice(markerIndex + marker.length).trim()
  if (payload.length === 0) return null
  try {
    const binary = atob(payload)
    const bytes = new Uint8Array(new ArrayBuffer(binary.length))
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index)
    }
    return { mime, bytes }
  } catch {
    return null
  }
}

function decodedToBlob(decoded: DecodedImageData): Blob {
  return new Blob([decoded.bytes], { type: decoded.mime })
}

export interface ParsedBackup {
  meta: BackupMeta & { exportedAt: string }
  settings: SettingRow[]
  recents: RecentRow[]
  pinned: PinnedRow[]
  pinOverrides: PinOverrideRow[]
  fieldNotes: FieldNoteRow[]
  photos: PhotoRow[]
  customTags: CustomTagRow[]
}

const DATA_KEYS = [
  'settings',
  'recents',
  'pinned',
  'pinOverrides',
  'fieldNotes',
  'photos',
  'customTags',
] as const

function optionalText(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null
}

/**
 * Validate + decode a backup file. Nothing is written here: every photo data
 * URL is decoded to a Blob first, so `applyBackup` only ever runs on clean data.
 */
export function parseBackup(text: string): BackupResult<ParsedBackup> {
  const bad = (error: string): BackupResult<ParsedBackup> => ({ ok: false, error })

  let raw: unknown
  try {
    raw = JSON.parse(text) as unknown
  } catch {
    return bad('That file is not valid JSON.')
  }
  if (!isRecord(raw)) return bad('A backup file must contain a JSON object.')
  if (raw.format !== BACKUP_FORMAT) {
    return bad('Not an Ops Companion backup — the file has no valid format marker.')
  }
  if (raw.version !== BACKUP_VERSION) {
    return bad(`Unsupported backup version: ${String(raw.version)} (expected ${BACKUP_VERSION}).`)
  }
  const data = raw.data
  if (!isRecord(data)) return bad('The backup is missing its data object.')
  for (const key of DATA_KEYS) {
    if (!Array.isArray(data[key])) return bad(`The backup is missing data.${key}.`)
  }

  /* ---- settings (known keys only; unknown keys ignored) ---- */
  const settings: SettingRow[] = []
  const rawSettings = data.settings as unknown[]
  for (let index = 0; index < rawSettings.length; index += 1) {
    const row = rawSettings[index]
    if (!isRecord(row) || !isNonEmptyString(row.key)) {
      return bad(`data.settings[${index}] is invalid.`)
    }
    if (row.key === 'theme') {
      if (row.value !== 'night' && row.value !== 'day') {
        return bad(`data.settings[${index}] has an invalid theme value.`)
      }
      settings.push({ key: 'theme', value: row.value })
    } else if (row.key === 'includeInactivePins') {
      if (typeof row.value !== 'boolean') {
        return bad(`data.settings[${index}] has an invalid includeInactivePins value.`)
      }
      settings.push({ key: 'includeInactivePins', value: row.value })
    }
  }

  /* ---- recents / pinned ---- */
  const recents: RecentRow[] = []
  const rawRecents = data.recents as unknown[]
  for (let index = 0; index < rawRecents.length; index += 1) {
    const row = rawRecents[index]
    if (!isRecord(row) || !isNonEmptyString(row.tag) || !isFiniteNumber(row.lastViewedAt)) {
      return bad(`data.recents[${index}] is invalid.`)
    }
    recents.push({ tag: row.tag, lastViewedAt: row.lastViewedAt })
  }

  const pinned: PinnedRow[] = []
  const rawPinned = data.pinned as unknown[]
  for (let index = 0; index < rawPinned.length; index += 1) {
    const row = rawPinned[index]
    if (!isRecord(row) || !isNonEmptyString(row.tag) || !isFiniteNumber(row.pinnedAt)) {
      return bad(`data.pinned[${index}] is invalid.`)
    }
    pinned.push({ tag: row.tag, pinnedAt: row.pinnedAt })
  }

  /* ---- pin overrides ---- */
  const pinOverrides: PinOverrideRow[] = []
  const rawOverrides = data.pinOverrides as unknown[]
  for (let index = 0; index < rawOverrides.length; index += 1) {
    const row = rawOverrides[index]
    if (
      !isRecord(row) ||
      !isNonEmptyString(row.tag) ||
      !isNonEmptyString(row.sheetId) ||
      !isValidCoord(row.x) ||
      !isValidCoord(row.y) ||
      !isFiniteNumber(row.updatedAt)
    ) {
      return bad(`data.pinOverrides[${index}] is invalid (coordinates must be 0–1).`)
    }
    pinOverrides.push({
      tag: row.tag,
      sheetId: row.sheetId,
      x: row.x,
      y: row.y,
      updatedAt: row.updatedAt,
    })
  }

  /* ---- field notes ---- */
  const fieldNotes: FieldNoteRow[] = []
  const rawNotes = data.fieldNotes as unknown[]
  for (let index = 0; index < rawNotes.length; index += 1) {
    const row = rawNotes[index]
    if (
      !isRecord(row) ||
      !isNonEmptyString(row.tag) ||
      !isNonEmptyString(row.note) ||
      !isFiniteNumber(row.updatedAt)
    ) {
      return bad(`data.fieldNotes[${index}] is invalid.`)
    }
    fieldNotes.push({ tag: row.tag, note: row.note.trim(), updatedAt: row.updatedAt })
  }
  return finishParse(raw, settings, recents, pinned, pinOverrides, fieldNotes, data, bad)
}

function finishParse(
  raw: Record<string, unknown>,
  settings: SettingRow[],
  recents: RecentRow[],
  pinned: PinnedRow[],
  pinOverrides: PinOverrideRow[],
  fieldNotes: FieldNoteRow[],
  data: Record<string, unknown>,
  bad: (error: string) => BackupResult<ParsedBackup>,
): BackupResult<ParsedBackup> {
  /* ---- custom tags (sheetId is NOT checked against manifest.sheets: a backup
     from a pack with an extra sheet must still import) ---- */
  const customTags: CustomTagRow[] = []
  const rawCustom = data.customTags as unknown[]
  for (let index = 0; index < rawCustom.length; index += 1) {
    const row = rawCustom[index]
    if (
      !isRecord(row) ||
      !isNonEmptyString(row.tag) ||
      !isNonEmptyString(row.description) ||
      !isEquipmentType(row.equipmentType) ||
      !isTagStatus(row.status) ||
      !isNonEmptyString(row.sheetId) ||
      !isValidCoord(row.x) ||
      !isValidCoord(row.y) ||
      !isFiniteNumber(row.createdAt) ||
      !isFiniteNumber(row.updatedAt)
    ) {
      return bad(`data.customTags[${index}] is invalid.`)
    }
    customTags.push({
      tag: row.tag.trim(),
      description: row.description.trim(),
      equipmentType: row.equipmentType,
      status: row.status,
      sheetId: row.sheetId,
      x: row.x,
      y: row.y,
      loop: optionalText(row.loop),
      service: optionalText(row.service),
      lineNumber: optionalText(row.lineNumber),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      local: true,
    })
  }

  /* ---- photos: every data URL is decoded to a Blob here, before any transaction ---- */
  const photos: PhotoRow[] = []
  const rawPhotos = data.photos as unknown[]
  for (let index = 0; index < rawPhotos.length; index += 1) {
    const row = rawPhotos[index]
    if (
      !isRecord(row) ||
      !isNonEmptyString(row.id) ||
      !isNonEmptyString(row.tag) ||
      !isFiniteNumber(row.width) ||
      !isFiniteNumber(row.height) ||
      row.width <= 0 ||
      row.height <= 0 ||
      !isFiniteNumber(row.createdAt)
    ) {
      return bad(`data.photos[${index}] is invalid.`)
    }
    const decoded = decodeBase64DataUrl(row.blob)
    if (!decoded) {
      return bad(
        `data.photos[${index}] is not a supported image (only JPEG, PNG or WebP data URLs are accepted).`,
      )
    }
    let thumb: Blob | null = null
    if (row.thumb !== null && row.thumb !== undefined) {
      const decodedThumb = decodeBase64DataUrl(row.thumb)
      if (!decodedThumb) {
        return bad(`data.photos[${index}].thumb is not a supported image.`)
      }
      thumb = decodedToBlob(decodedThumb)
    }
    photos.push({
      id: row.id,
      tag: row.tag,
      blob: decodedToBlob(decoded),
      thumb,
      width: row.width,
      height: row.height,
      caption: typeof row.caption === 'string' ? row.caption.slice(0, 200) : '',
      createdAt: row.createdAt,
    })
  }

  return {
    ok: true,
    value: {
      meta: {
        exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : '',
        unitCode: typeof raw.unitCode === 'string' ? raw.unitCode : null,
        unitName: typeof raw.unitName === 'string' ? raw.unitName : null,
        sourceRev: typeof raw.sourceRev === 'string' ? raw.sourceRev : null,
      },
      settings,
      recents,
      pinned,
      pinOverrides,
      fieldNotes,
      photos,
      customTags,
    },
  }
}

export type BackupMode = 'merge' | 'replace'

export interface ImportSummary {
  mode: BackupMode
  settings: number
  recents: number
  pinned: number
  pinOverrides: number
  fieldNotes: number
  photos: number
  customTags: number
}

/**
 * Write a parsed backup. One `rw` transaction across all 7 stores: `replace`
 * clears first, `merge` upserts (imported rows win on key conflict). Any
 * failure aborts the whole transaction — existing data is never half-wiped.
 */
export async function applyBackup(
  backup: ParsedBackup,
  mode: BackupMode,
): Promise<BackupResult<ImportSummary>> {
  try {
    const db = getDb()
    await db.open()
    const summary = await db.transaction(
      'rw',
      [db.settings, db.recents, db.pinned, db.pinOverrides, db.fieldNotes, db.photos, db.customTags],
      async () => {
        if (mode === 'replace') {
          await db.settings.clear()
          await db.recents.clear()
          await db.pinned.clear()
          await db.pinOverrides.clear()
          await db.fieldNotes.clear()
          await db.photos.clear()
          await db.customTags.clear()
        }
        await db.settings.bulkPut(backup.settings)
        await db.recents.bulkPut(backup.recents)
        await db.pinned.bulkPut(backup.pinned)
        await db.pinOverrides.bulkPut(backup.pinOverrides)
        await db.fieldNotes.bulkPut(backup.fieldNotes)
        await db.photos.bulkPut(backup.photos)
        await db.customTags.bulkPut(backup.customTags)

        // Keep the recents cap true even after a merge.
        const sorted = sortRecents(await db.recents.toArray())
        const drop = sorted.slice(RECENTS_LIMIT).map((row) => row.tag)
        if (drop.length > 0) await db.recents.bulkDelete(drop)

        return {
          mode,
          settings: backup.settings.length,
          recents: backup.recents.length,
          pinned: backup.pinned.length,
          pinOverrides: backup.pinOverrides.length,
          fieldNotes: backup.fieldNotes.length,
          photos: backup.photos.length,
          customTags: backup.customTags.length,
        }
      },
    )
    return { ok: true, value: summary }
  } catch (error) {
    console.warn('[backup] import failed', error)
    return { ok: false, error: describeDbError(error) }
  }
}
