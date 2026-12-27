import { ArrowRight, Box, ChevronRight, Star, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useOpsData } from '../../db/OpsDataContext'
import { alarmSlots, normalRangeText } from '../../lib/alarms'
import { interlockSummary } from '../../lib/interlocks'
import { tagSheetEntries } from '../../lib/tags'
import type { Manifest, TagRecord } from '../../types/unitData'
import { PhaseNotice } from './PhaseNotice'
import { CopyButton, FailActionBadge, LocalBadge, StatusPill } from './TagBits'

interface TagCardSheetProps {
  tag: TagRecord
  manifest: Manifest
  /** Sheet currently shown by the viewer, so "Also on …" only lists other sheets. */
  activeSheetId: string | null
  /** True for a tag that exists only in IndexedDB (customTags). */
  local?: boolean
  zIndex: number
  onClose: () => void
  onOpenDetails: () => void
  onJumpSheet: (sheetId: string) => void
}

/**
 * 3-second equipment card (compact bottom sheet docked above the bottom nav).
 * Everything is absent-safe: no range / no alarms / no interlock / no location
 * all render a muted `—` instead of an empty gap or `NaN`.
 */
export function TagCardSheet({
  tag,
  manifest,
  activeSheetId,
  local = false,
  zIndex,
  onClose,
  onOpenDetails,
  onJumpSheet,
}: TagCardSheetProps) {
  const [locateNotice, setLocateNotice] = useState(false)
  const { pinned, togglePinned } = useOpsData()
  const isPinned = pinned.some((row) => row.tag === tag.tag)

  const alarmBits = useMemo(
    () =>
      alarmSlots(tag)
        .filter((slot) => slot.kind !== 'missing')
        .map((slot) => `${slot.key}: ${slot.short}`),
    [tag],
  )
  const rangeText = useMemo(() => normalRangeText(tag), [tag])
  const otherSheets = useMemo(() => {
    const entries = tagSheetEntries(tag, manifest)
    if (entries.length <= 1) return []
    const others = entries.filter((entry) => entry.sheet.id !== activeSheetId)
    return others.length > 0 ? others : entries
  }, [tag, manifest, activeSheetId])

  const locationLine = [tag.location?.elevation, tag.location?.access]
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .join(' · ')

  return (
    <section
      className="tag-card"
      style={{ zIndex }}
      role="dialog"
      aria-label={`Tag card ${tag.tag}`}
    >
      <span className="tag-card__handle" aria-hidden="true" />

      <header className="tag-card__head">
        <h2 className="tag-card__tag">
          <span>{tag.tag}</span>
          {local ? <LocalBadge /> : null}
          <CopyButton value={tag.tag} label="Copy tag" />
        </h2>
        <div className="tag-card__head-meta">
          {tag.loop ? <span className="tag-chip tag-chip--loop">Loop {tag.loop}</span> : null}
          <StatusPill tag={tag} />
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
          <button
            type="button"
            className="icon-button icon-button--compact"
            onClick={onClose}
            aria-label={`Close tag card ${tag.tag}`}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      </header>

      <p className="tag-card__desc">{tag.description}</p>

      {tag.failAction ? <FailActionBadge action={tag.failAction} /> : null}

      <dl className="tag-card__grid">
        <div className="tag-card__cell">
          <dt>Normal</dt>
          <dd>{rangeText ?? '—'}</dd>
        </div>
        <div className="tag-card__cell">
          <dt>Alarms</dt>
          <dd>{alarmBits.length > 0 ? alarmBits.join(' · ') : '—'}</dd>
        </div>
        <div className="tag-card__cell">
          <dt>Interlock</dt>
          <dd>{interlockSummary(tag)}</dd>
        </div>
      </dl>

      {locationLine ? <p className="tag-card__location">{locationLine}</p> : null}

      {otherSheets.length > 0 ? (
        <div className="tag-card__sheets">
          <span className="tag-card__sheets-label">Also on</span>
          {otherSheets.map(({ sheet }) => (
            <button
              key={sheet.id}
              type="button"
              className="tag-chip tag-chip--sheet"
              onClick={() => onJumpSheet(sheet.id)}
            >
              {sheet.id}
              <ArrowRight size={12} aria-hidden="true" />
            </button>
          ))}
        </div>
      ) : null}

      {locateNotice ? (
        <PhaseNotice meshName={tag.location?.meshName} onDismiss={() => setLocateNotice(false)} />
      ) : null}

      <div className="tag-card__actions">
        <button
          type="button"
          className="action-button action-button--ghost"
          onClick={() => setLocateNotice(true)}
        >
          <Box size={16} aria-hidden="true" />
          <span>LOCATE IN 3D</span>
        </button>
        <button
          type="button"
          className="action-button action-button--primary"
          onClick={onOpenDetails}
        >
          <span>DETAILS</span>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
    </section>
  )
}
