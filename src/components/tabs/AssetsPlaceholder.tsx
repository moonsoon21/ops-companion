import { List } from 'lucide-react'
import type { TagRecord } from '../../types/unitData'
import { EmptyState } from '../common/EmptyState'

interface AssetsPlaceholderProps {
  tags: TagRecord[]
}

/** Phase 1A placeholder that doubles as proof the data pack loaded. */
export function AssetsPlaceholder({ tags }: AssetsPlaceholderProps) {
  const active = tags.filter((tag) => tag.status === 'active').length
  const inactive = tags.filter((tag) => tag.status === 'inactive').length
  const dismantled = tags.filter((tag) => tag.status === 'dismantled').length
  const areas = new Set(
    tags.map((tag) => tag.location?.area).filter((area): area is string => Boolean(area)),
  ).size

  return (
    <div className="tab-scroll">
      <EmptyState
        icon={List}
        title="Asset directory arrives in Phase 1B"
        body="A read-only directory grouped by unit area, with Equipment / Instruments / Valves / PSVs / Interlocks filter chips and a tap-through to the equipment card."
        meta={[
          `${tags.length} tags loaded from unit-data/tags.json`,
          `${active} active · ${inactive} inactive · ${dismantled} dismantled`,
          `${areas} areas in location.area`,
        ]}
      />
    </div>
  )
}
