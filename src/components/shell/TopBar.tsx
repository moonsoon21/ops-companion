import { BookOpen, Moon, Search, Settings, Sun } from 'lucide-react'
import { useUnitData } from '../../data/UnitDataContext'
import { useTheme } from '../../theme/ThemeContext'
import { useOnlineStatus } from './useOnlineStatus'

interface TopBarProps {
  onOpenLegend: () => void
  onOpenSettings: () => void
}

/** `U100-DEMO — Unit 100` from `unitCode` + the short (pre-em-dash) `unitName`. */
function unitBadge(unitCode: string, unitName: string): string {
  const shortName = unitName.split('—')[0]?.trim() || unitName.trim()
  return unitCode ? `${unitCode} — ${shortName}` : shortName
}

export function TopBar({ onOpenLegend, onOpenSettings }: TopBarProps) {
  const { state } = useUnitData()
  const { theme, toggleTheme } = useTheme()
  const online = useOnlineStatus()

  const manifest = state.status === 'ready' ? state.data.manifest : null
  const badge = manifest
    ? unitBadge(manifest.unitCode, manifest.unitName)
    : state.status === 'error'
      ? 'Unit data unavailable'
      : 'Loading unit data…'

  const themeLabel = theme === 'night' ? 'Switch to day mode' : 'Switch to night mode'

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
        <div
          className="search-stub"
          role="search"
          aria-disabled="true"
          aria-label="Search tags, loops, lines — fuzzy search arrives in Phase 1B"
          title="Fuzzy search arrives in Phase 1B"
        >
          <Search size={18} aria-hidden="true" />
          <span className="search-stub__text">Search tags, loops, lines…</span>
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
