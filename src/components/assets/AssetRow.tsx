import { ChevronRight } from 'lucide-react'
import { useMemo } from 'react'
import { assetMetaBits, tagPrefix, tagSheetIds } from '../../lib/tags'
import type { TagRecord } from '../../types/unitData'
import { FailActionBadge, LocalBadge, StatusPill } from '../tags/TagBits'

interface AssetRowProps {
  tag: TagRecord
  /** True for a tag that exists only in IndexedDB (customTags). */
  local?: boolean
  onOpen: () => void
}

/** One directory row — tapping anywhere opens the full Tag Details screen. */
export function AssetRow({ tag, local = false, onOpen }: AssetRowProps) {
  const meta = useMemo(() => assetMetaBits(tag), [tag])
  const sheetIds = useMemo(() => tagSheetIds(tag), [tag])
  const interlocks = tag.interlocks ?? []

  return (
    <li>
      <button
        type="button"
        className="asset-row"
        onClick={onOpen}
        aria-label={`Open tag details for ${tag.tag}`}
      >
        <span className="asset-row__avatar" aria-hidden="true">
          {tagPrefix(tag)}
        </span>

        <span className="asset-row__main">
          <span className="asset-row__top">
            <strong className="asset-row__tag">{tag.tag}</strong>
            {local ? <LocalBadge compact /> : null}
            <StatusPill tag={tag} />
          </span>
          <span className="asset-row__desc">{tag.description}</span>
          {meta.length > 0 ? <span className="asset-row__meta">{meta.join(' · ')}</span> : null}
          {interlocks.length > 0 || tag.failAction ? (
            <span className="asset-row__chips">
              {interlocks.map((id) => (
                <span key={id} className="tag-chip tag-chip--interlock">
                  Interlock: {id}
                </span>
              ))}
              {tag.failAction ? <FailActionBadge action={tag.failAction} /> : null}
            </span>
          ) : null}
          {sheetIds.length > 1 ? (
            <span className="asset-row__sheets">Sheets: {sheetIds.join(', ')}</span>
          ) : null}
          {sheetIds.length === 0 ? (
            <span className="asset-row__sheets">No sheet pinned</span>
          ) : null}
        </span>

        <ChevronRight size={18} aria-hidden="true" className="asset-row__chevron" />
      </button>
    </li>
  )
}
