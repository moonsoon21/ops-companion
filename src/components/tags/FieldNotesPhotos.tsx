import { ImagePlus, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { useOpsData } from '../../db/OpsDataContext'
import type { PhotoRow } from '../../db/opsDb'
import { deletePhoto, listPhotos, putPhoto } from '../../db/opsRepo'
import { compressImage, newPhotoId } from '../../lib/photos'
import type { TagRecord } from '../../types/unitData'

interface FieldNotesPhotosProps {
  tag: TagRecord
  /** Opens the full-screen lightbox layer (topmost in the Back stack). */
  onOpenPhoto: (photoId: string) => void
}

function formatTime(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  } catch {
    return '—'
  }
}

type NoteStatus = 'idle' | 'saving' | 'saved'

/**
 * Personal Field Notes + Photos for one tag (Phase 1C).
 *
 * - `tags.json` `fieldNotes` stays read-only and is rendered by TagDetailsScreen
 *   ("Source note"); this component only ever touches IndexedDB.
 * - Photos: `<input type="file" accept="image/*" capture="environment">` →
 *   canvas downscale (≤1280px, JPEG q0.75) + ~320px thumbnail → Blob in Dexie.
 * - Thumbnails render from managed object URLs that are revoked on every list
 *   change and on unmount (no leaked `blob:` URLs).
 */
export function FieldNotesPhotos({ tag, onOpenPhoto }: FieldNotesPhotosProps) {
  const { notes, saveNote, refreshPhotoCount } = useOpsData()
  const savedNote = notes.find((row) => row.tag === tag.tag) ?? null

  const [draft, setDraft] = useState(savedNote?.note ?? '')
  const [noteStatus, setNoteStatus] = useState<NoteStatus>('idle')
  const [noteError, setNoteError] = useState<string | null>(null)

  const [photos, setPhotos] = useState<PhotoRow[]>([])
  const [thumbUrls, setThumbUrls] = useState<Map<string, string>>(new Map())
  const [busy, setBusy] = useState(false)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [reloadToken, setReloadToken] = useState(0)

  // Follow the stored note when the tag changes or the row is replaced (import).
  useEffect(() => {
    setDraft(savedNote?.note ?? '')
    setNoteStatus('idle')
    setNoteError(null)
  }, [tag.tag, savedNote?.note, savedNote?.updatedAt])

  // Load this tag's photos.
  useEffect(() => {
    let cancelled = false
    void listPhotos(tag.tag).then((result) => {
      if (cancelled) return
      if (result.ok) {
        setPhotos(result.value)
        setPhotoError(null)
      } else {
        setPhotos([])
        setPhotoError(result.error)
      }
    })
    return () => {
      cancelled = true
    }
  }, [tag.tag, reloadToken])

  // Managed object URLs: created per list, revoked on change and on unmount.
  useEffect(() => {
    const map = new Map<string, string>()
    for (const photo of photos) {
      map.set(photo.id, URL.createObjectURL(photo.thumb ?? photo.blob))
    }
    setThumbUrls(map)
    return () => {
      for (const url of map.values()) URL.revokeObjectURL(url)
    }
  }, [photos])

  const savedText = savedNote?.note ?? ''
  const dirty = draft.trim() !== savedText
  const noteStatusText =
    noteStatus === 'saving'
      ? 'Saving…'
      : dirty
        ? 'Unsaved changes'
        : savedNote
          ? `Saved ${formatTime(savedNote.updatedAt)}`
          : 'No personal note yet'

  const handleSaveNote = useCallback(async () => {
    setNoteStatus('saving')
    setNoteError(null)
    const result = await saveNote(tag.tag, draft)
    if (!result.ok) {
      setNoteStatus('idle')
      setNoteError(result.error)
      return
    }
    setDraft(result.value?.note ?? '')
    setNoteStatus('saved')
  }, [draft, saveNote, tag.tag])

  const handleFile = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0]
      // Reset so re-picking the same file still fires `change`.
      event.target.value = ''
      if (!file) return
      setBusy(true)
      setPhotoError(null)
      try {
        const compressed = await compressImage(file)
        const result = await putPhoto({
          id: newPhotoId(),
          tag: tag.tag,
          blob: compressed.blob,
          thumb: compressed.thumb,
          width: compressed.width,
          height: compressed.height,
          caption: '',
          createdAt: Date.now(),
        })
        if (!result.ok) {
          setPhotoError(result.error)
          return
        }
        setReloadToken((value) => value + 1)
        void refreshPhotoCount()
      } catch (error) {
        setPhotoError(error instanceof Error ? error.message : 'Could not add that photo.')
      } finally {
        setBusy(false)
      }
    },
    [refreshPhotoCount, tag.tag],
  )

  const handleDelete = useCallback(
    async (id: string) => {
      const result = await deletePhoto(id)
      setConfirmingId(null)
      if (!result.ok) {
        setPhotoError(result.error)
        return
      }
      setPhotos((current) => current.filter((photo) => photo.id !== id))
      void refreshPhotoCount()
    },
    [refreshPhotoCount],
  )

  return (
    <div className="field-notes">
      <div className="field-note">
        <label className="field-note__label" htmlFor={`field-note-${tag.tag}`}>
          My field notes (this device)
        </label>
        <textarea
          id={`field-note-${tag.tag}`}
          className="field-note__input"
          rows={3}
          value={draft}
          placeholder="What you found in the field…"
          onChange={(event) => {
            setDraft(event.target.value)
            setNoteStatus('idle')
          }}
        />
        <div className="field-note__actions">
          <button
            type="button"
            className="action-button action-button--primary"
            disabled={!dirty || noteStatus === 'saving'}
            onClick={() => void handleSaveNote()}
          >
            {noteStatus === 'saving' ? 'Saving…' : 'Save note'}
          </button>
          <span className="field-note__status" role="status">
            {noteStatusText}
          </span>
        </div>
        {noteError ? (
          <p className="field-note__error" role="alert">
            {noteError}
          </p>
        ) : null}
        <p className="field-note__hint">Clear the text and save to delete your note.</p>
      </div>

      <div className="photo-block">
        <div className="photo-block__head">
          <span className="photo-block__count">
            {photos.length} photo{photos.length === 1 ? '' : 's'} stored
          </span>
          <button
            type="button"
            className="action-button action-button--ghost"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            <ImagePlus size={16} aria-hidden="true" />
            <span>{busy ? 'Compressing…' : 'Add photo'}</span>
          </button>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="photo-input"
          aria-label={`Add a field photo for ${tag.tag}`}
          onChange={(event) => void handleFile(event)}
        />
        {photoError ? (
          <p className="field-note__error" role="alert">
            {photoError}
          </p>
        ) : null}
        {photos.length === 0 ? (
          <p className="details-muted">No photos stored yet for this tag.</p>
        ) : (
          <ul className="photo-grid">
            {photos.map((photo) => {
              const url = thumbUrls.get(photo.id)
              const confirming = confirmingId === photo.id
              return (
                <li key={photo.id} className="photo-tile">
                  <button
                    type="button"
                    className="photo-tile__open"
                    onClick={() => onOpenPhoto(photo.id)}
                    aria-label={`Open photo${photo.caption ? ` — ${photo.caption}` : ''} for ${tag.tag}`}
                  >
                    {url ? (
                      <img src={url} alt={photo.caption || `Field photo of ${tag.tag}`} />
                    ) : (
                      <span className="photo-tile__placeholder" aria-hidden="true" />
                    )}
                  </button>
                  {photo.caption ? <p className="photo-tile__caption">{photo.caption}</p> : null}
                  {confirming ? (
                    <div
                      className="photo-tile__confirm"
                      role="group"
                      aria-label="Confirm delete photo"
                    >
                      <span>Delete?</span>
                      <button
                        type="button"
                        className="photo-tile__confirm-cancel"
                        onClick={() => setConfirmingId(null)}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="photo-tile__confirm-delete"
                        onClick={() => void handleDelete(photo.id)}
                      >
                        Delete
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="photo-tile__delete"
                      onClick={() => setConfirmingId(photo.id)}
                      aria-label={`Delete photo for ${tag.tag}`}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
