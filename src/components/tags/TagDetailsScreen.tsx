import { ArrowLeft, ArrowUpRight, Box, FileText, Lock, Star, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useOpsData } from '../../db/OpsDataContext'
import { listPhotos } from '../../db/opsRepo'
import { resolveInterlocks } from '../../lib/interlocks'
import { formatCoords, tagSheetEntries } from '../../lib/tags'
import type { Interlock, Legend, Manifest, TagRecord } from '../../types/unitData'
import { AlarmRangeBar } from './AlarmRangeBar'
import { FieldNotesPhotos } from './FieldNotesPhotos'
import { InterlockCard } from './InterlockCard'
import { LineSpecChips } from './LineSpecChips'
import { PhaseNotice } from './PhaseNotice'
import {
  CopyButton,
  FailActionBadge,
  HazardChip,
  LocalBadge,
  StatusPill,
  TypeChip,
} from './TagBits'

interface TagDetailsScreenProps {
  tag: TagRecord
  manifest: Manifest
  interlocks: Interlock[]
  legend: Legend | null
  /** True for a tag that exists only in IndexedDB (customTags). */
  local?: boolean
  zIndex: number
  onClose: () => void
  onOpenInterlock: (id: string) => void
  onJumpSheet: (sheetId: string, coords?: { x?: number | null; y?: number | null }) => void
  /** Opens the topmost lightbox layer for a stored photo. */
  onOpenPhoto: (photoId: string) => void
  /** Called after a local tag (and its cascade) was deleted — clears the stack. */
  onLocalTagDeleted?: () => void
}

/**
 * Full-screen Tag Details (mockup-details). Every optional block is
 * absent-safe: missing setpoints render `—`, `"HOLD"` renders as a badge,
 * a tag with no `sheets[]` (P-009A) shows "No sheet pinned" with the jump
 * disabled, and the v2-only fields (verificationStatus, parentTag,
 * quickChecks, typicalRefs, section) simply disappear when absent.
 */
export function TagDetailsScreen({
  tag,
  manifest,
  interlocks,
  legend,
  local = false,
  zIndex,
  onClose,
  onOpenInterlock,
  onJumpSheet,
  onOpenPhoto,
  onLocalTagDeleted,
}: TagDetailsScreenProps) {
  const [locateNotice, setLocateNotice] = useState(false)
  const { pinned, togglePinned, notes, overrides, resetOverride, deleteCustomTag } = useOpsData()
  const isPinned = pinned.some((row) => row.tag === tag.tag)
  const hasNote = notes.some((row) => row.tag === tag.tag)
  const [deletePrompt, setDeletePrompt] = useState<{ photos: number; note: boolean } | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const sheetEntries = useMemo(() => tagSheetEntries(tag, manifest), [tag, manifest])
  const resolved = useMemo(() => resolveInterlocks(tag, interlocks), [tag, interlocks])
  const offPageLinks = useMemo(
    () => (tag.offPageLinks ?? []).filter((link) => Boolean(link && link.sheetId)),
    [tag],
  )
  const quickChecks = (tag.quickChecks ?? []).filter((check) => check.trim().length > 0)
  const typicalRefs = (tag.typicalRefs ?? []).filter((ref) => ref.trim().length > 0)
  const primary = sheetEntries[0] ?? null
  const meshName = tag.location?.meshName ?? null
  const coordsLabel = formatCoords(tag.location?.coords3d)
  const interlockCount = resolved.found.length + resolved.missing.length
  const primaryTab = primary?.sheet.type === 'plot' ? 'PLOT' : 'P&ID'

  const jumpPrimary = () => {
    if (!primary) return
    onJumpSheet(primary.sheet.id, { x: primary.ref.x, y: primary.ref.y })
  }

  const askDeleteLocal = async () => {
    setDeleteError(null)
    const result = await listPhotos(tag.tag)
    setDeletePrompt({ photos: result.ok ? result.value.length : 0, note: hasNote })
  }

  const confirmDeleteLocal = async () => {
    setDeleteBusy(true)
    setDeleteError(null)
    const result = await deleteCustomTag(tag.tag)
    setDeleteBusy(false)
    if (!result.ok) {
      setDeleteError(result.error)
      return
    }
    setDeletePrompt(null)
    onLocalTagDeleted?.()
  }

  const deleteSummary = deletePrompt
    ? [
        deletePrompt.note ? 'its field note' : null,
        deletePrompt.photos > 0
          ? `${deletePrompt.photos} photo${deletePrompt.photos === 1 ? '' : 's'}`
          : null,
      ].filter((part): part is string => Boolean(part))
    : []

  return (
    <section
      className="details-screen"
      style={{ zIndex }}
      role="dialog"
      aria-modal="true"
      aria-label={`Tag details ${tag.tag}`}
    >
      <header className="details-screen__header">
        <button type="button" className="icon-button" onClick={onClose} aria-label="Back">
          <ArrowLeft size={20} aria-hidden="true" />
        </button>
        <h1 className="details-screen__title">TAG DETAILS</h1>
      </header>

      <div className="details-screen__body">
        <section className="details-head">
          <p className="details-head__tag">
            <span>{tag.tag}</span>
            {local ? <LocalBadge /> : null}
            <CopyButton value={tag.tag} label="Copy tag" />
            <button
              type="button"
              className={`icon-button icon-button--compact star-button${isPinned ? ' is-pinned' : ''}`}
              aria-pressed={isPinned}
              aria-label={isPinned ? `Unpin ${tag.tag}` : `Pin ${tag.tag} to watch-list`}
              title={isPinned ? 'Remove from pinned' : 'Pin to watch-list'}
              onClick={() => void togglePinned(tag.tag)}
            >
              <Star size={18} aria-hidden="true" fill={isPinned ? 'currentColor' : 'none'} />
            </button>
          </p>
          <p className="details-head__desc">{tag.description}</p>
          <p className="details-head__meta">
            {tag.loop ? <span className="details-head__loop">Loop: {tag.loop}</span> : null}
            <StatusPill tag={tag} full />
          </p>
          <p className="details-head__source">
            Source: {tag.sourceRev}
            {tag.section ? ` · ${tag.section}` : ''}
          </p>
          <div className="details-head__chips">
            {(tag.hazards ?? []).map((hazard) => (
              <HazardChip key={hazard} hazard={hazard} />
            ))}
            <TypeChip tag={tag} />
            {tag.failAction ? <FailActionBadge action={tag.failAction} /> : null}
            {tag.parentTag ? (
              <span className="tag-chip tag-chip--parent">Parent: {tag.parentTag}</span>
            ) : null}
          </div>
        </section>

        {local ? (
          <section className="details-section details-local">
            <p className="details-muted">
              Local tag — added on this device, not in tags.json. Unverified.
            </p>
            {deletePrompt ? (
              <div className="danger-confirm" role="group" aria-label="Confirm delete local tag">
                <p className="danger-confirm__text">
                  Delete {tag.tag} from this device
                  {deleteSummary.length > 0 ? ` — this also removes ${deleteSummary.join(' and ')}` : ''}?
                </p>
                <button
                  type="button"
                  className="action-button action-button--ghost"
                  disabled={deleteBusy}
                  onClick={() => setDeletePrompt(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="action-button action-button--danger"
                  disabled={deleteBusy}
                  onClick={() => void confirmDeleteLocal()}
                >
                  {deleteBusy ? 'Deleting…' : 'Delete tag'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="action-button action-button--danger"
                onClick={() => void askDeleteLocal()}
              >
                <Trash2 size={16} aria-hidden="true" />
                <span>Delete local tag</span>
              </button>
            )}
            {deleteError ? (
              <p className="field-note__error" role="alert">
                {deleteError}
              </p>
            ) : null}
          </section>
        ) : null}

        <AlarmRangeBar tag={tag} />

        <section className="details-section">
          <h2 className="details-section__title">Line specification &amp; service</h2>
          <LineSpecChips tag={tag} legend={legend} />
        </section>

        <section className="details-section">
          <h2 className="details-section__title">Linked interlocks ({interlockCount})</h2>
          {interlockCount === 0 ? (
            <p className="details-muted">No linked interlocks in tags.json.</p>
          ) : (
            <div className="interlock-list">
              {resolved.found.map((interlock) => (
                <InterlockCard
                  key={interlock.id}
                  interlock={interlock}
                  onOpen={() => onOpenInterlock(interlock.id)}
                />
              ))}
              {resolved.missing.map((id) => (
                <button
                  key={id}
                  type="button"
                  className="interlock-card interlock-card--missing"
                  onClick={() => onOpenInterlock(id)}
                  aria-label={`Open interlock ${id}`}
                >
                  <span className="interlock-card__head">
                    <Lock size={14} aria-hidden="true" />
                    <strong>Interlock {id}</strong>
                    <ArrowUpRight size={16} aria-hidden="true" className="interlock-card__chevron" />
                  </span>
                  <span className="interlock-card__row">Not found in interlocks.json.</span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="details-section">
          <h2 className="details-section__title">Physical location &amp; access</h2>
          {tag.location ? (
            <div className="details-kv">
              <p>
                <span className="details-kv__key">Area:</span> {tag.location.area || '—'}
                {tag.location.elevation ? ` · ${tag.location.elevation}` : ''}
              </p>
              <p>
                <span className="details-kv__key">Access:</span> {tag.location.access || '—'}
              </p>
              <p className="details-kv__mono">
                Mesh name: {meshName ?? '—'} · Coordinates: {coordsLabel ?? '—'}
              </p>
            </div>
          ) : (
            <p className="details-muted">No physical location in tags.json.</p>
          )}
        </section>

        <section className="details-section">
          <h2 className="details-section__title">Sheets ({sheetEntries.length})</h2>
          {sheetEntries.length === 0 ? (
            <p className="details-muted">
              Not pinned on any sheet — this tag has no sheets[] entry in tags.json.
            </p>
          ) : (
            <ul className="jump-list">
              {sheetEntries.map(({ sheet, ref }) => {
                const override =
                  overrides.find((row) => row.tag === tag.tag && row.sheetId === sheet.id) ?? null
                return (
                  <li key={sheet.id}>
                    <button
                      type="button"
                      className="jump-button"
                      onClick={() => onJumpSheet(sheet.id, { x: ref.x, y: ref.y })}
                    >
                      <span className="jump-button__main">
                        <span className="jump-button__id">
                          {sheet.id}
                          {override ? (
                            <span className="tag-chip tag-chip--warn jump-button__moved">
                              MOVED IN FIELD
                            </span>
                          ) : null}
                        </span>
                        <span className="jump-button__title">{sheet.title}</span>
                      </span>
                      <ArrowUpRight size={16} aria-hidden="true" />
                    </button>
                    {override ? (
                      <button
                        type="button"
                        className="jump-reset"
                        onClick={() => void resetOverride(tag.tag, sheet.id)}
                        aria-label={`Reset pin for ${tag.tag} on ${sheet.id} to its tags.json position`}
                      >
                        Reset pin to default
                      </button>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        {offPageLinks.length > 0 ? (
          <section className="details-section">
            <h2 className="details-section__title">Off-page connections ({offPageLinks.length})</h2>
            <ul className="jump-list">
              {offPageLinks.map((link, index) => (
                <li key={`${link.direction}:${link.sheetId}:${index}`}>
                  <button
                    type="button"
                    className="jump-button"
                    onClick={() =>
                      onJumpSheet(link.sheetId, {
                        x: Number.isFinite(link.x) ? link.x : undefined,
                        y: Number.isFinite(link.y) ? link.y : undefined,
                      })
                    }
                  >
                    <span className="jump-button__main">
                      <span className="jump-button__id">
                        {link.direction === 'to' ? 'To' : 'From'} {link.label || link.sheetId}
                      </span>
                      <span className="jump-button__title">{link.sheetId}</span>
                    </span>
                    <ArrowUpRight size={16} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {quickChecks.length > 0 ? (
          <section className="details-section">
            <h2 className="details-section__title">Quick checks</h2>
            <ul className="details-list">
              {quickChecks.map((check) => (
                <li key={check}>• {check}</li>
              ))}
            </ul>
          </section>
        ) : null}

        {typicalRefs.length > 0 ? (
          <section className="details-section">
            <h2 className="details-section__title">Typical references</h2>
            <div className="details-head__chips">
              {typicalRefs.map((ref) => (
                <span key={ref} className="tag-chip tag-chip--type">
                  {ref}
                </span>
              ))}
            </div>
          </section>
        ) : null}

        <section className="details-section">
          <h2 className="details-section__title">Field notes &amp; photos</h2>
          {tag.fieldNotes ? (
            <div className="details-note">
              <p className="details-note__label">Source note (tags.json)</p>
              <p className="details-note__text">{tag.fieldNotes}</p>
            </div>
          ) : null}
          <FieldNotesPhotos tag={tag} onOpenPhoto={onOpenPhoto} />
        </section>
      </div>

      <footer className="details-screen__footer">
        {locateNotice ? (
          <PhaseNotice meshName={meshName} onDismiss={() => setLocateNotice(false)} />
        ) : null}
        <div className="details-screen__actions">
          <button
            type="button"
            className="action-button action-button--ghost"
            onClick={() => setLocateNotice(true)}
          >
            <Box size={16} aria-hidden="true" />
            <span>LOCATE IN 3D</span>
          </button>
          {primary ? (
            <button
              type="button"
              className="action-button action-button--primary"
              onClick={jumpPrimary}
            >
              <FileText size={16} aria-hidden="true" />
              <span>
                VIEW ON {primaryTab} ({primary.sheet.id})
              </span>
            </button>
          ) : (
            <button
              type="button"
              className="action-button action-button--primary"
              disabled
              aria-disabled="true"
            >
              <FileText size={16} aria-hidden="true" />
              <span>NO SHEET PINNED</span>
            </button>
          )}
        </div>
        <p className="safety-footer">
          Ref: {tag.sourceRev} — Verify in field for live/PTW/LOTO decisions.
        </p>
      </footer>
    </section>
  )
}
