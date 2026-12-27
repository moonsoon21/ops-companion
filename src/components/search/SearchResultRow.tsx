import { ChevronRight, Layers, Lock, MapPin } from 'lucide-react'
import { useMemo, type KeyboardEvent } from 'react'
import { normalValueText } from '../../lib/alarms'
import { tagPrefix, tagSheetEntries } from '../../lib/tags'
import type { Manifest, TagRecord } from '../../types/unitData'
import { CopyButton, FailActionBadge, LocalBadge, StatusPill, typeLabel } from '../tags/TagBits'
import { Highlight } from './Highlight'

interface SearchResultRowProps {
  tag: TagRecord
  manifest: Manifest
  query: string
  /** True for a tag that exists only in IndexedDB (customTags). */
  local?: boolean
  onPick: () => void
  onChooseSheets: () => void
}

/** One fuzzy-search result. Tap the row to jump + open the card; the multi-sheet badge opens the chooser. */
export function SearchResultRow({
  tag,
  manifest,
  query,
  local = false,
  onPick,
  onChooseSheets,
}: SearchResultRowProps) {
  const entries = useMemo(() => tagSheetEntries(tag, manifest), [tag, manifest])
  const multi = entries.length > 1
  const primary = entries[0] ?? null

  const badgeLabel = multi
    ? `SHEETS (${entries.length})`
    : primary
      ? `VIEW ON ${primary.sheet.id}`
      : 'NO SHEET PINNED'

  const normal = normalValueText(tag)
  const metaBits = [
    tag.loop ? `Loop: ${tag.loop}` : null,
    typeLabel(tag),
    normal ? `Normal: ${normal}` : null,
  ].filter((bit): bit is string => Boolean(bit))

  const locationBits = [tag.location?.area, tag.location?.elevation]
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .join(' · ')

  const sheetsLine = multi
    ? `Found on ${entries.length} sheets: ${entries.map((entry) => entry.sheet.id).join(', ')}`
    : null

  const handleKeyDown = (event: KeyboardEvent<HTMLLIElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onPick()
    }
  }

  return (
    <li
      className="result-row"
      role="button"
      tabIndex={0}
      onClick={onPick}
      onKeyDown={handleKeyDown}
      aria-label={`${tag.tag} — ${tag.description}`}
    >
      <span className="result-row__avatar" aria-hidden="true">
        {tagPrefix(tag)}
      </span>

      <div className="result-row__main">
        <p className="result-row__title">
          <strong>
            <Highlight text={tag.tag} query={query} />
          </strong>
          {local ? <LocalBadge /> : null}
          <CopyButton value={tag.tag} label="Copy tag" />
        </p>
        <p className="result-row__desc">{tag.description}</p>
        <p className="result-row__badges">
          <StatusPill tag={tag} full />
          {tag.failAction ? <FailActionBadge action={tag.failAction} /> : null}
        </p>
        {metaBits.length > 0 ? <p className="result-row__meta">{metaBits.join(' · ')}</p> : null}
        {locationBits ? (
          <p className="result-row__meta">
            <MapPin size={12} aria-hidden="true" /> {locationBits}
          </p>
        ) : null}
        {(tag.interlocks ?? []).length > 0 ? (
          <p className="result-row__meta">
            <Lock size={12} aria-hidden="true" /> Interlock: {(tag.interlocks ?? []).join(', ')}
          </p>
        ) : null}
        {sheetsLine ? (
          <p className="result-row__meta">
            <Layers size={12} aria-hidden="true" /> {sheetsLine}
          </p>
        ) : null}
      </div>

      <div className="result-row__action">
        {multi ? (
          <button
            type="button"
            className="result-badge result-badge--button"
            onClick={(event) => {
              event.stopPropagation()
              onChooseSheets()
            }}
            aria-label={`Choose sheet for ${tag.tag} — ${entries.length} sheets`}
          >
            {badgeLabel}
            <ChevronRight size={12} aria-hidden="true" />
          </button>
        ) : (
          <span className="result-badge">{badgeLabel}</span>
        )}
      </div>
    </li>
  )
}
