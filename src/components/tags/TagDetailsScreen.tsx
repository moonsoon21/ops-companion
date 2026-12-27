import { ArrowLeft, ArrowUpRight, Box, FileText, Lock } from 'lucide-react'
import { useMemo, useState } from 'react'
import { resolveInterlocks } from '../../lib/interlocks'
import { formatCoords, tagSheetEntries } from '../../lib/tags'
import type { Interlock, Legend, Manifest, TagRecord } from '../../types/unitData'
import { AlarmRangeBar } from './AlarmRangeBar'
import { InterlockCard } from './InterlockCard'
import { LineSpecChips } from './LineSpecChips'
import { PhaseNotice } from './PhaseNotice'
import { CopyButton, FailActionBadge, HazardChip, StatusPill, TypeChip } from './TagBits'

interface TagDetailsScreenProps {
  tag: TagRecord
  manifest: Manifest
  interlocks: Interlock[]
  legend: Legend | null
  zIndex: number
  onClose: () => void
  onOpenInterlock: (id: string) => void
  onJumpSheet: (sheetId: string, coords?: { x?: number | null; y?: number | null }) => void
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
  zIndex,
  onClose,
  onOpenInterlock,
  onJumpSheet,
}: TagDetailsScreenProps) {
  const [locateNotice, setLocateNotice] = useState(false)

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
            <CopyButton value={tag.tag} label="Copy tag" />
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
              {sheetEntries.map(({ sheet, ref }) => (
                <li key={sheet.id}>
                  <button
                    type="button"
                    className="jump-button"
                    onClick={() => onJumpSheet(sheet.id, { x: ref.x, y: ref.y })}
                  >
                    <span className="jump-button__main">
                      <span className="jump-button__id">{sheet.id}</span>
                      <span className="jump-button__title">{sheet.title}</span>
                    </span>
                    <ArrowUpRight size={16} aria-hidden="true" />
                  </button>
                </li>
              ))}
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
          <p className="details-muted details-muted--boxed">
            Field notes and photo capture arrive in Phase 1C (IndexedDB). Nothing is stored or
            uploaded in this build.
          </p>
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
