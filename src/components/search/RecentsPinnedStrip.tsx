import { Pin, Star } from 'lucide-react'
import type { ReactNode } from 'react'
import type { TagRecord } from '../../types/unitData'

interface RecentsPinnedStripProps {
  pinned: TagRecord[]
  recents: TagRecord[]
  /** Local-only tag ids get the LOCAL badge inside the chip. */
  localTagIds: ReadonlySet<string>
  onPick: (tag: TagRecord) => void
}

interface ChipRowProps {
  label: string
  icon: ReactNode
  tags: TagRecord[]
  localTagIds: ReadonlySet<string>
  onPick: (tag: TagRecord) => void
}

function ChipRow({ label, icon, tags, localTagIds, onPick }: ChipRowProps) {
  if (tags.length === 0) return null
  return (
    <div className="quick-strip__group">
      <span className="quick-strip__label">
        {icon}
        {label}
      </span>
      {/* Horizontal scroll stays inside the row: 393px viewports never overflow. */}
      <div className="quick-strip__scroll" role="list">
        {tags.map((tag) => (
          <button
            key={tag.tag}
            type="button"
            role="listitem"
            className="quick-chip"
            onClick={() => onPick(tag)}
            aria-label={`Open ${tag.tag} — ${tag.description}`}
          >
            <span className="quick-chip__tag">{tag.tag}</span>
            {localTagIds.has(tag.tag) ? <span className="quick-chip__local">LOCAL</span> : null}
          </button>
        ))}
      </div>
    </div>
  )
}

/**
 * Recents & Pinned strip (IndexedDB-backed). Tapping a chip uses the same
 * jump + card path as a search result row; nothing auto-jumps on its own.
 */
export function RecentsPinnedStrip({ pinned, recents, localTagIds, onPick }: RecentsPinnedStripProps) {
  if (pinned.length === 0 && recents.length === 0) return null
  return (
    <section className="quick-strip" aria-label="Pinned and recent tags">
      <ChipRow
        label="PINNED"
        icon={<Star size={12} aria-hidden="true" />}
        tags={pinned}
        localTagIds={localTagIds}
        onPick={onPick}
      />
      <ChipRow
        label="RECENTS"
        icon={<Pin size={12} aria-hidden="true" />}
        tags={recents}
        localTagIds={localTagIds}
        onPick={onPick}
      />
    </section>
  )
}
