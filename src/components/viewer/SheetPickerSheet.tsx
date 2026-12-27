import { Check, ChevronDown, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { filterSheets, groupSheets } from '../../lib/sheets'
import type { Sheet } from '../../types/unitData'
import { BottomSheet } from '../common/BottomSheet'

interface SheetPickerSheetProps {
  open: boolean
  sheets: Sheet[]
  activeSheetId: string | null
  onSelect: (sheetId: string) => void
  onClose: () => void
  zIndex?: number
  topLayer?: boolean
}

export function SheetPickerSheet({
  open,
  sheets,
  activeSheetId,
  onSelect,
  onClose,
  zIndex,
  topLayer,
}: SheetPickerSheetProps) {
  const [query, setQuery] = useState('')
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})

  useEffect(() => {
    if (open) {
      setQuery('')
      setCollapsed({})
    }
  }, [open])

  const groups = useMemo(() => groupSheets(filterSheets(sheets, query)), [sheets, query])

  const toggleGroup = (key: string) => {
    setCollapsed((current) => ({ ...current, [key]: !current[key] }))
  }

  return (
    <BottomSheet
      open={open}
      title="Sheet Picker"
      subtitle={`${sheets.length} sheet${sheets.length === 1 ? '' : 's'} available in this unit`}
      onClose={onClose}
      zIndex={zIndex}
      topLayer={topLayer}
    >
      <div className="sheet-filter">
        <Search size={16} aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Filter by sheet ID or title…"
          aria-label="Filter sheets"
          autoComplete="off"
          spellCheck={false}
        />
      </div>

      {groups.length === 0 ? (
        <p className="sheet-empty">No sheet matches “{query}”.</p>
      ) : (
        groups.map((group) => {
          const isCollapsed = Boolean(collapsed[group.key])
          return (
            <section key={group.key} className="sheet-group">
              <button
                type="button"
                className="sheet-group__header"
                aria-expanded={!isCollapsed}
                onClick={() => toggleGroup(group.key)}
              >
                <ChevronDown
                  size={16}
                  aria-hidden="true"
                  className={`sheet-group__chevron${isCollapsed ? ' is-collapsed' : ''}`}
                />
                <span className="sheet-group__label">{group.label}</span>
                <span className="sheet-group__count">{group.sheets.length}</span>
              </button>

              {isCollapsed ? null : (
                <ul className="sheet-list">
                  {group.sheets.map((sheet) => {
                    const isActive = sheet.id === activeSheetId
                    return (
                      <li key={sheet.id}>
                        <button
                          type="button"
                          className={`sheet-item${isActive ? ' is-active' : ''}`}
                          aria-current={isActive ? 'true' : undefined}
                          onClick={() => onSelect(sheet.id)}
                        >
                          <span className="sheet-item__text">
                            <span className="sheet-item__id">{sheet.id}</span>
                            <span className="sheet-item__title">{sheet.title}</span>
                          </span>
                          {isActive ? <Check size={18} aria-hidden="true" /> : null}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          )
        })
      )}
    </BottomSheet>
  )
}
