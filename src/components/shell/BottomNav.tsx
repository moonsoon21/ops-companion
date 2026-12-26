import { Box, List, MapPin, Waypoints, type LucideIcon } from 'lucide-react'
import type { TabId } from '../../types/unitData'

interface NavItem {
  id: TabId
  label: string
  icon: LucideIcon
}

const NAV_ITEMS: NavItem[] = [
  { id: 'pid', label: 'P&ID', icon: Waypoints },
  { id: 'three-d', label: '3D', icon: Box },
  { id: 'plot', label: 'PLOT', icon: MapPin },
  { id: 'assets', label: 'ASSETS', icon: List },
]

interface BottomNavProps {
  activeTab: TabId
  onChange: (tab: TabId) => void
}

export function BottomNav({ activeTab, onChange }: BottomNavProps) {
  return (
    <nav className="bottom-nav" aria-label="Primary">
      {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
        const active = id === activeTab
        return (
          <button
            key={id}
            type="button"
            className={`bottom-nav__item${active ? ' is-active' : ''}`}
            aria-current={active ? 'page' : undefined}
            onClick={() => onChange(id)}
          >
            <Icon size={22} aria-hidden="true" />
            <span>{label}</span>
          </button>
        )
      })}
    </nav>
  )
}
