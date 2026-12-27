import { BookOpen, Moon, Search, Settings, Sun, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useUnitData } from '../../data/UnitDataContext'
import { useTheme } from '../../theme/ThemeContext'
import { useOnlineStatus } from './useOnlineStatus'

interface TopBarProps {
  onOpenLegend: () => void
  onOpenSettings: () => void
  searchQuery: string
  onSearchQueryChange: (value: string) => void
  onOpenSearch: () => void
  /** True while the Search Drawer is the topmost layer. */
  searchActive: boolean
}

/** `U100-DEMO — Unit 100` from `unitCode` + the short (pre-em-dash) `unitName`. */
function unitBadge(unitCode: string, unitName: string): string {
  const shortName = unitName.split('—')[0]?.trim() || unitName.trim()
  return unitCode ? `${unitCode} — ${shortName}` : shortName
}

export function TopBar({
  onOpenLegend,
  onOpenSettings,
  searchQuery,
  onSearchQueryChange,
  onOpenSearch,
  searchActive,
}: TopBarProps) {
  const { state } = useUnitData()
  const { theme, toggleTheme } = useTheme()
  const online = useOnlineStatus()
  const inputRef = useRef<HTMLInputElement>(null)

  // Focus the input when the search layer opens; blur it when the layer closes
  // (including via Android Back / popstate) so the soft keyboard dismisses.
  useEffect(() => {
    const input = inputRef.current
    if (!input) return
    if (searchActive) {
      input.focus()
    } else {
      input.blur()
    }
  }, [searchActive])

  const manifest = state.status === 'ready' ? state.data.manifest : null
  const badge = manifest
    ? unitBadge(manifest.unitCode, manifest.unitName)
    : state.status === 'error'
      ? 'Unit data unavailable'
      : 'Loading unit data…'

  const themeLabel = theme === 'night' ? 'Switch to day mode' : 'Switch to night mode'

  const clearSearch = () => {
    onSearchQueryChange('')
    inputRef.current?.focus()
  }

  return (
    <header className="topbar">
      <div className="topbar__row">
        <span
          className={`online-dot${online ? ' is-online' : ' is-offline'}`}
          role="img"
          aria-label={online ? 'Online' : 'Offline — using cached data'}
          title={online ? 'Online' : 'Offline — using cached data'}
        />
        <span className="topbar__unit" title={badge}>
          {badge}
        </span>
        <button
          type="button"
          className="icon-button"
          onClick={toggleTheme}
          aria-label={themeLabel}
          title={themeLabel}
        >
          {theme === 'night' ? (
            <Sun size={20} aria-hidden="true" />
          ) : (
            <Moon size={20} aria-hidden="true" />
          )}
        </button>
        <button
          type="button"
          className="icon-button"
          onClick={onOpenSettings}
          aria-label="Settings"
          title="Settings"
        >
          <Settings size={20} aria-hidden="true" />
        </button>
      </div>

      <div className="topbar__search-row">
        <div className="search-field" role="search">
          <Search size={18} aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            className="search-field__input"
            value={searchQuery}
            onChange={(event) => onSearchQueryChange(event.target.value)}
            onFocus={onOpenSearch}
            onClick={onOpenSearch}
            placeholder="Search tags, loops, lines…"
            aria-label="Search tags, loops, lines"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
          />
          {searchQuery ? (
            <button
              type="button"
              className="search-field__clear"
              onClick={clearSearch}
              aria-label="Clear search"
            >
              <X size={18} aria-hidden="true" />
            </button>
          ) : null}
        </div>
        <button
          type="button"
          className="icon-button"
          onClick={onOpenLegend}
          aria-label="Legend and line decoder"
          title="Legend / Line Decoder"
        >
          <BookOpen size={20} aria-hidden="true" />
        </button>
      </div>
    </header>
  )
}
