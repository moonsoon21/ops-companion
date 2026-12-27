import { Search, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import {
  categoryCounts,
  groupAssetsByArea,
  statusCounts,
  type AssetCategoryFilter,
} from '../../lib/catalog'
import { searchTags, type SearchDoc } from '../../lib/search'
import type { TagRecord } from '../../types/unitData'
import { CategoryChips } from '../common/CategoryChips'
import { ToggleSwitch } from '../common/ToggleSwitch'
import { AssetRow } from './AssetRow'

interface AssetsDirectoryProps {
  tags: TagRecord[]
  index: SearchDoc[]
  /** Local-only tag ids (customTags) — rows get the LOCAL badge. */
  localTagIds: ReadonlySet<string>
  onOpenTag: (tagId: string) => void
}

/**
 * ASSETS directory (mockup-assets): prefix-insensitive inline filter, category
 * chips with dataset counts, area grouping and an off-by-default
 * "Show Inactive / Dismantled" switch (C-901 and P-009A stay hidden until it
 * is turned on). Chips show dataset counts; the list respects the toggle.
 */
export function AssetsDirectory({ tags, index, localTagIds, onOpenTag }: AssetsDirectoryProps) {
  const [category, setCategory] = useState<AssetCategoryFilter>('all')
  const [includeInactive, setIncludeInactive] = useState(false)
  const [query, setQuery] = useState('')

  const counts = useMemo(() => categoryCounts(tags), [tags])
  const statuses = useMemo(() => statusCounts(tags), [tags])
  const localCount = useMemo(
    () => tags.filter((tag) => localTagIds.has(tag.tag)).length,
    [tags, localTagIds],
  )
  const matches = useMemo(
    () => searchTags(index, query, { category, includeInactive }),
    [index, query, category, includeInactive],
  )
  const groups = useMemo(() => groupAssetsByArea(matches), [matches])

  return (
    <div className="assets-directory tab-scroll">
      <header className="assets-directory__head">
        <h1 className="assets-directory__title">ASSETS DIRECTORY</h1>
        <p className="assets-directory__subtitle">
          {tags.length - localCount} tags from unit-data/tags.json
          {localCount > 0 ? ` · ${localCount} local` : ''} · {counts.all} in the register
        </p>
      </header>

      <div className="search-field search-field--inline">
        <Search size={16} aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search tags, loops, lines…"
          aria-label="Filter assets"
          autoComplete="off"
          spellCheck={false}
        />
        {query ? (
          <button
            type="button"
            className="search-field__clear"
            onClick={() => setQuery('')}
            aria-label="Clear filter"
          >
            <X size={16} aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <CategoryChips
        value={category}
        counts={counts}
        onChange={setCategory}
        label="Filter assets by category"
      />

      <div className="assets-directory__status">
        <span className="assets-directory__status-text">
          {statuses.active} Active · {statuses.inactive + statuses.dismantled} Inactive
        </span>
        <ToggleSwitch
          checked={includeInactive}
          onChange={setIncludeInactive}
          label="Show Inactive / Dismantled"
        />
      </div>

      {groups.length === 0 ? (
        <p className="sheet-empty">No assets match the current filter.</p>
      ) : (
        groups.map((group) => (
          <section key={group.area} className="assets-group">
            <h2 className="assets-group__title">
              {group.area.toUpperCase()} <span>({group.tags.length})</span>
            </h2>
            <ul className="assets-list">
              {group.tags.map((tag) => (
                <AssetRow
                  key={tag.tag}
                  tag={tag}
                  local={localTagIds.has(tag.tag)}
                  onOpen={() => onOpenTag(tag.tag)}
                />
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  )
}
