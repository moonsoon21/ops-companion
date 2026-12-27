import { useMemo } from 'react'
import type { AssetCategoryFilter } from '../../lib/catalog'
import { searchTags, type SearchDoc } from '../../lib/search'
import type { Manifest, TagRecord } from '../../types/unitData'
import { BottomSheet } from '../common/BottomSheet'
import { CategoryChips } from '../common/CategoryChips'
import { ToggleSwitch } from '../common/ToggleSwitch'
import { RecentsPinnedStrip } from './RecentsPinnedStrip'
import { SearchResultRow } from './SearchResultRow'

interface SearchDrawerProps {
  open: boolean
  query: string
  index: SearchDoc[]
  manifest: Manifest
  category: AssetCategoryFilter
  onCategoryChange: (value: AssetCategoryFilter) => void
  includeInactive: boolean
  onIncludeInactiveChange: (value: boolean) => void
  counts: Record<AssetCategoryFilter, number>
  /** Watch-list (Dexie `pinned`) resolved against the current tag set. */
  pinnedTags: TagRecord[]
  /** Last viewed (Dexie `recents`, capped) resolved against the current tag set. */
  recentTags: TagRecord[]
  /** Local-only tag ids — rows + chips get the LOCAL badge. */
  localTagIds: ReadonlySet<string>
  onPick: (tag: TagRecord) => void
  onChooseSheets: (tag: TagRecord) => void
  onClose: () => void
  zIndex: number
  topLayer: boolean
}

/**
 * Fuzzy search drawer (mockup-search). The real input lives in the top bar, so
 * this sheet never steals focus and never auto-jumps: the operator always taps
 * a result. `inactive` / `dismantled` tags stay hidden unless toggled on.
 */
export function SearchDrawer({
  open,
  query,
  index,
  manifest,
  category,
  onCategoryChange,
  includeInactive,
  onIncludeInactiveChange,
  counts,
  pinnedTags,
  recentTags,
  localTagIds,
  onPick,
  onChooseSheets,
  onClose,
  zIndex,
  topLayer,
}: SearchDrawerProps) {
  const results = useMemo(
    () => searchTags(index, query, { category, includeInactive }),
    [index, query, category, includeInactive],
  )
  const trimmed = query.trim()
  const title = trimmed
    ? `${results.length} result${results.length === 1 ? '' : 's'} for “${trimmed}”`
    : `${results.length} tag${results.length === 1 ? '' : 's'}`

  return (
    <BottomSheet
      open={open}
      title={title}
      subtitle={includeInactive ? 'Includes inactive & dismantled' : 'All Active'}
      onClose={onClose}
      zIndex={zIndex}
      topLayer={topLayer}
      variant="search"
      autoFocusClose={false}
    >
      <RecentsPinnedStrip
        pinned={pinnedTags}
        recents={recentTags}
        localTagIds={localTagIds}
        onPick={onPick}
      />

      <CategoryChips
        value={category}
        counts={counts}
        onChange={onCategoryChange}
        label="Filter search results by category"
      />
      <div className="search-toggle-row">
        <ToggleSwitch
          checked={includeInactive}
          onChange={onIncludeInactiveChange}
          label="Show Inactive / Dismantled"
        />
      </div>

      {results.length === 0 ? (
        <p className="sheet-empty">
          No tags match “{trimmed}”. Try a tag, loop number, line number or interlock ID.
        </p>
      ) : (
        <ul className="result-list">
          {results.map((tag) => (
            <SearchResultRow
              key={tag.tag}
              tag={tag}
              manifest={manifest}
              query={query}
              local={localTagIds.has(tag.tag)}
              onPick={() => onPick(tag)}
              onChooseSheets={() => onChooseSheets(tag)}
            />
          ))}
        </ul>
      )}
    </BottomSheet>
  )
}
