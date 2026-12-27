import {
  RECENTS_LIMIT,
  describeDbError,
  getDb,
  type CustomTagRow,
  type FieldNoteRow,
  type OpsSettings,
  type PhotoRow,
  type PinOverrideRow,
  type PinnedRow,
  type RecentRow,
} from './opsDb'
import {
  isFiniteNumber,
  isNonEmptyString,
  isValidCoord,
  isValidCustomTag,
  isValidFieldNote,
  isValidOverride,
  isValidPinned,
  isValidRecent,
  parseSettingsRows,
  sortRecents,
} from './opsValidate'

export type RepoResult<T> = { ok: true; value: T } | { ok: false; error: string }

function fail(error: unknown): { ok: false; error: string } {
  console.warn('[opsRepo]', error)
  return { ok: false, error: describeDbError(error) }
}

export interface OpsSnapshot {
  settings: OpsSettings
  recents: RecentRow[]
  pinned: PinnedRow[]
  overrides: PinOverrideRow[]
  notes: FieldNoteRow[]
  customTags: CustomTagRow[]
  photoCount: number
}

/** Everything the shell needs at boot. Invalid rows are dropped, never thrown. */
export async function loadSnapshot(): Promise<RepoResult<OpsSnapshot>> {
  try {
    const db = getDb()
    await db.open()
    const [settingRows, recentRows, pinnedRows, overrideRows, noteRows, customRows, photoCount] =
      await Promise.all([
        db.settings.toArray(),
        db.recents.toArray(),
        db.pinned.toArray(),
        db.pinOverrides.toArray(),
        db.fieldNotes.toArray(),
        db.customTags.toArray(),
        db.photos.count(),
      ])
    return {
      ok: true,
      value: {
        settings: parseSettingsRows(settingRows),
        recents: sortRecents(recentRows.filter(isValidRecent)).slice(0, RECENTS_LIMIT),
        pinned: pinnedRows.filter(isValidPinned).sort((a, b) => b.pinnedAt - a.pinnedAt),
        overrides: overrideRows.filter(isValidOverride),
        notes: noteRows.filter(isValidFieldNote),
        customTags: customRows
          .filter(isValidCustomTag)
          .sort((a, b) => a.tag.localeCompare(b.tag)),
        photoCount,
      },
    }
  } catch (error) {
    return fail(error)
  }
}

export async function saveSetting(
  key: keyof OpsSettings,
  value: OpsSettings[keyof OpsSettings],
): Promise<RepoResult<null>> {
  try {
    const db = getDb()
    await db.open()
    await db.settings.put({ key, value })
    return { ok: true, value: null }
  } catch (error) {
    return fail(error)
  }
}

/* ---------- Recents (capped at RECENTS_LIMIT) ---------- */

export async function recordRecent(tag: string): Promise<RepoResult<RecentRow[]>> {
  if (!isNonEmptyString(tag)) return { ok: false, error: 'Invalid tag id.' }
  try {
    const db = getDb()
    await db.open()
    const kept = await db.transaction('rw', db.recents, async () => {
      await db.recents.put({ tag, lastViewedAt: Date.now() })
      const sorted = sortRecents(await db.recents.toArray())
      const keep = sorted.slice(0, RECENTS_LIMIT)
      const drop = sorted.slice(RECENTS_LIMIT).map((row) => row.tag)
      if (drop.length > 0) await db.recents.bulkDelete(drop)
      return keep
    })
    return { ok: true, value: kept }
  } catch (error) {
    return fail(error)
  }
}

/* ---------- Pinned (watch-list) ---------- */

export async function setPinned(tag: string, pinned: boolean): Promise<RepoResult<PinnedRow[]>> {
  if (!isNonEmptyString(tag)) return { ok: false, error: 'Invalid tag id.' }
  try {
    const db = getDb()
    await db.open()
    const rows = await db.transaction('rw', db.pinned, async () => {
      if (pinned) await db.pinned.put({ tag, pinnedAt: Date.now() })
      else await db.pinned.delete(tag)
      return (await db.pinned.toArray())
        .filter(isValidPinned)
        .sort((a, b) => b.pinnedAt - a.pinnedAt)
    })
    return { ok: true, value: rows }
  } catch (error) {
    return fail(error)
  }
}

/* ---------- Pin overrides ---------- */

export async function putOverride(
  tag: string,
  sheetId: string,
  x: number,
  y: number,
): Promise<RepoResult<PinOverrideRow>> {
  if (!isNonEmptyString(tag) || !isNonEmptyString(sheetId)) {
    return { ok: false, error: 'Invalid pin reference.' }
  }
  if (!isValidCoord(x) || !isValidCoord(y)) {
    return { ok: false, error: 'Pin coordinates must be between 0 and 1.' }
  }
  try {
    const db = getDb()
    await db.open()
    const row: PinOverrideRow = { tag, sheetId, x, y, updatedAt: Date.now() }
    await db.pinOverrides.put(row)
    return { ok: true, value: row }
  } catch (error) {
    return fail(error)
  }
}

export async function deleteOverride(tag: string, sheetId: string): Promise<RepoResult<null>> {
  try {
    const db = getDb()
    await db.open()
    await db.pinOverrides.delete([tag, sheetId])
    return { ok: true, value: null }
  } catch (error) {
    return fail(error)
  }
}

/* ---------- Field notes ---------- */

/** Empty / whitespace-only text deletes the row (never stores an empty note). */
export async function saveFieldNote(
  tag: string,
  note: string,
): Promise<RepoResult<FieldNoteRow | null>> {
  if (!isNonEmptyString(tag)) return { ok: false, error: 'Invalid tag id.' }
  const text = note.trim()
  try {
    const db = getDb()
    await db.open()
    if (!text) {
      await db.fieldNotes.delete(tag)
      return { ok: true, value: null }
    }
    const row: FieldNoteRow = { tag, note: text, updatedAt: Date.now() }
    await db.fieldNotes.put(row)
    return { ok: true, value: row }
  } catch (error) {
    return fail(error)
  }
}

/* ---------- Photos ---------- */

export async function countPhotos(): Promise<RepoResult<number>> {
  try {
    const db = getDb()
    await db.open()
    return { ok: true, value: await db.photos.count() }
  } catch (error) {
    return fail(error)
  }
}

export async function listPhotos(tag: string): Promise<RepoResult<PhotoRow[]>> {
  try {
    const db = getDb()
    await db.open()
    const rows = await db.photos.where('tag').equals(tag).sortBy('createdAt')
    return { ok: true, value: rows }
  } catch (error) {
    return fail(error)
  }
}

export async function getPhoto(id: string): Promise<RepoResult<PhotoRow | null>> {
  try {
    const db = getDb()
    await db.open()
    const row = await db.photos.get(id)
    return { ok: true, value: row ?? null }
  } catch (error) {
    return fail(error)
  }
}

export async function putPhoto(row: PhotoRow): Promise<RepoResult<PhotoRow>> {
  if (
    !isNonEmptyString(row.id) ||
    !isNonEmptyString(row.tag) ||
    !(row.blob instanceof Blob) ||
    !isFiniteNumber(row.width) ||
    !isFiniteNumber(row.height)
  ) {
    return { ok: false, error: 'Invalid photo record.' }
  }
  try {
    const db = getDb()
    await db.open()
    await db.photos.put(row)
    return { ok: true, value: row }
  } catch (error) {
    return fail(error)
  }
}

export async function deletePhoto(id: string): Promise<RepoResult<null>> {
  try {
    const db = getDb()
    await db.open()
    await db.photos.delete(id)
    return { ok: true, value: null }
  } catch (error) {
    return fail(error)
  }
}

export async function updatePhotoCaption(
  id: string,
  caption: string,
): Promise<RepoResult<PhotoRow | null>> {
  try {
    const db = getDb()
    await db.open()
    const existing = await db.photos.get(id)
    if (!existing) return { ok: true, value: null }
    const next: PhotoRow = { ...existing, caption: caption.trim().slice(0, 200) }
    await db.photos.put(next)
    return { ok: true, value: next }
  } catch (error) {
    return fail(error)
  }
}

/* ---------- Custom tags ---------- */

export async function addCustomTag(row: CustomTagRow): Promise<RepoResult<CustomTagRow>> {
  if (!isValidCustomTag(row)) return { ok: false, error: 'Invalid local tag.' }
  try {
    const db = getDb()
    await db.open()
    // `add` (not `put`) so an existing local tag with the same id is never overwritten.
    await db.customTags.add({ ...row, local: true })
    return { ok: true, value: { ...row, local: true } }
  } catch (error) {
    if (error instanceof Error && error.name === 'ConstraintError') {
      return { ok: false, error: `A local tag named ${row.tag} already exists.` }
    }
    return fail(error)
  }
}

/**
 * Delete a local tag and every row that belongs to it — recents, pinned,
 * pin overrides, field notes and photos — inside one `rw` transaction.
 */
export async function deleteCustomTagCascade(
  tag: string,
): Promise<RepoResult<{ photos: number }>> {
  try {
    const db = getDb()
    await db.open()
    const removed = await db.transaction(
      'rw',
      [db.customTags, db.recents, db.pinned, db.pinOverrides, db.fieldNotes, db.photos],
      async () => {
        const photos = await db.photos.where('tag').equals(tag).count()
        await db.customTags.delete(tag)
        await db.recents.delete(tag)
        await db.pinned.delete(tag)
        await db.pinOverrides.where('tag').equals(tag).delete()
        await db.fieldNotes.delete(tag)
        await db.photos.where('tag').equals(tag).delete()
        return { photos }
      },
    )
    return { ok: true, value: removed }
  } catch (error) {
    return fail(error)
  }
}

/* ---------- Clear everything ---------- */

export async function clearAll(): Promise<RepoResult<null>> {
  try {
    const db = getDb()
    await db.open()
    await db.transaction(
      'rw',
      [db.settings, db.recents, db.pinned, db.pinOverrides, db.fieldNotes, db.photos, db.customTags],
      async () => {
        await db.settings.clear()
        await db.recents.clear()
        await db.pinned.clear()
        await db.pinOverrides.clear()
        await db.fieldNotes.clear()
        await db.photos.clear()
        await db.customTags.clear()
      },
    )
    return { ok: true, value: null }
  } catch (error) {
    return fail(error)
  }
}
