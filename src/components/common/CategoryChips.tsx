import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  type AssetCategoryFilter,
} from '../../lib/catalog'

interface CategoryChipsProps {
  value: AssetCategoryFilter
  counts: Record<AssetCategoryFilter, number>
  onChange: (value: AssetCategoryFilter) => void
  /** Accessible prefix so stacked panels don't duplicate chip names. */
  label: string
}

const FILTERS: AssetCategoryFilter[] = ['all', ...CATEGORY_ORDER]

/** Shared category chips for the Search Drawer and the ASSETS directory. */
export function CategoryChips({ value, counts, onChange, label }: CategoryChipsProps) {
  return (
    <div className="filter-chips" role="group" aria-label={label}>
      {FILTERS.map((filter) => {
        const active = filter === value
        return (
          <button
            key={filter}
            type="button"
            className={`filter-chip${active ? ' is-active' : ''}`}
            aria-pressed={active}
            onClick={() => onChange(filter)}
          >
            {CATEGORY_LABELS[filter]} ({counts[filter] ?? 0})
          </button>
        )
      })}
    </div>
  )
}
