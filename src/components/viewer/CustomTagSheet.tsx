import { useEffect, useState, type FormEvent } from 'react'
import type { CustomTagInput } from '../../db/OpsDataContext'
import type { CustomTagRow } from '../../db/opsDb'
import type { RepoResult } from '../../db/opsRepo'
import { normalizeCustomTagId } from '../../lib/effectiveTags'
import type { EquipmentType, Sheet, TagRecord } from '../../types/unitData'
import { BottomSheet } from '../common/BottomSheet'

interface CustomTagSheetProps {
  open: boolean
  sheetId: string
  /** Null when the sheet id is not in manifest.sheets — the tag is still allowed. */
  sheet: Sheet | null
  /** Normalized [0.0–1.0] tapped position. */
  x: number
  y: number
  existingTags: TagRecord[]
  onSave: (input: CustomTagInput) => Promise<RepoResult<CustomTagRow>>
  onClose: () => void
  zIndex: number
  topLayer: boolean
}

const TYPE_OPTIONS: { value: EquipmentType; label: string }[] = [
  { value: 'equipment', label: 'Equipment' },
  { value: 'instrument', label: 'Instrument' },
  { value: 'valve', label: 'Valve' },
  { value: 'interlock', label: 'Interlock' },
]

/**
 * Compact "new local tag" bottom sheet, opened by tapping an empty spot while
 * Pin Edit mode is unlocked. The record is stored in IndexedDB only and is
 * always badged LOCAL / SOURCE UNVERIFIED — it never touches tags.json.
 */
export function CustomTagSheet({
  open,
  sheetId,
  sheet,
  x,
  y,
  existingTags,
  onSave,
  onClose,
  zIndex,
  topLayer,
}: CustomTagSheetProps) {
  const [tagId, setTagId] = useState('')
  const [description, setDescription] = useState('')
  const [equipmentType, setEquipmentType] = useState<EquipmentType>('equipment')
  const [loop, setLoop] = useState('')
  const [service, setService] = useState('')
  const [lineNumber, setLineNumber] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  // Reset the form whenever the sheet layer is opened for a new spot.
  useEffect(() => {
    setTagId('')
    setDescription('')
    setEquipmentType('equipment')
    setLoop('')
    setService('')
    setLineNumber('')
    setError(null)
    setSaving(false)
  }, [sheetId, x, y])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    const normalized = normalizeCustomTagId(tagId)
    if (!normalized) {
      setError('Enter a tag ID.')
      return
    }
    if (existingTags.some((tag) => tag.tag === normalized)) {
      setError(`${normalized} already exists in this unit — pick a different ID.`)
      return
    }
    if (!description.trim()) {
      setError('Add a short description so the tag is recognizable in the field.')
      return
    }
    setSaving(true)
    const result = await onSave({
      tag: normalized,
      description,
      equipmentType,
      sheetId,
      x,
      y,
      loop,
      service,
      lineNumber,
    })
    setSaving(false)
    if (!result.ok) setError(result.error)
  }

  return (
    <BottomSheet
      open={open}
      title="New local tag"
      subtitle={`${sheet ? `${sheet.id} · ${sheet.title}` : sheetId} · x ${x.toFixed(3)} · y ${y.toFixed(3)}`}
      onClose={onClose}
      zIndex={zIndex}
      topLayer={topLayer}
    >
      <form className="custom-tag-form" onSubmit={(event) => void handleSubmit(event)}>
        <p className="details-muted">
          Stored on this device only, marked LOCAL and SOURCE UNVERIFIED. tags.json is never
          changed.
        </p>

        <label className="form-field" htmlFor="custom-tag-id">
          <span className="form-field__label">Tag ID</span>
          <input
            id="custom-tag-id"
            className="form-field__input"
            type="text"
            value={tagId}
            onChange={(event) => setTagId(event.target.value)}
            placeholder="e.g. TI-999"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={32}
            required
          />
        </label>

        <label className="form-field" htmlFor="custom-tag-desc">
          <span className="form-field__label">Description</span>
          <input
            id="custom-tag-desc"
            className="form-field__input"
            type="text"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Found in field — e.g. local pressure gauge"
            autoComplete="off"
            maxLength={120}
            required
          />
        </label>

        <fieldset className="form-field form-field--chips">
          <legend className="form-field__label">Type</legend>
          <div className="form-chip-row" role="radiogroup" aria-label="Local tag type">
            {TYPE_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={equipmentType === option.value}
                className={`form-chip${equipmentType === option.value ? ' is-active' : ''}`}
                onClick={() => setEquipmentType(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="form-grid">
          <label className="form-field" htmlFor="custom-tag-loop">
            <span className="form-field__label">Loop (optional)</span>
            <input
              id="custom-tag-loop"
              className="form-field__input"
              type="text"
              value={loop}
              onChange={(event) => setLoop(event.target.value)}
              autoComplete="off"
              maxLength={24}
            />
          </label>
          <label className="form-field" htmlFor="custom-tag-service">
            <span className="form-field__label">Service (optional)</span>
            <input
              id="custom-tag-service"
              className="form-field__input"
              type="text"
              value={service}
              onChange={(event) => setService(event.target.value)}
              autoComplete="off"
              maxLength={60}
            />
          </label>
        </div>

        <label className="form-field" htmlFor="custom-tag-line">
          <span className="form-field__label">Line number (optional)</span>
          <input
            id="custom-tag-line"
            className="form-field__input"
            type="text"
            value={lineNumber}
            onChange={(event) => setLineNumber(event.target.value)}
            placeholder={'e.g. 2"-CW-2001-CS'}
            autoComplete="off"
            maxLength={48}
          />
        </label>

        {error ? (
          <p className="field-note__error" role="alert">
            {error}
          </p>
        ) : null}

        <div className="custom-tag-form__actions">
          <button type="button" className="action-button action-button--ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="action-button action-button--primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save local tag'}
          </button>
        </div>
      </form>
    </BottomSheet>
  )
}
