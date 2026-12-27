import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react'
import { useOpsData } from '../db/OpsDataContext'
import type { ThemeMode } from '../types/unitData'

const THEME_COLORS: Record<ThemeMode, string> = {
  night: '#0B0F14',
  day: '#F5F7FA',
}

interface ThemeContextValue {
  theme: ThemeMode
  toggleTheme: () => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

/**
 * Night is the cold-boot default (`index.html` paints `#0B0F14` and sets
 * `data-theme="night"`). The persisted choice lives in the Dexie `settings`
 * store — never in the browser's synchronous key-value storage
 * (.clinerules/02-pwa-and-storage.md). Because the theme is derived from the
 * store, a backup import or "Clear Local Data" re-hydrates it immediately.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const { settings, updateSetting } = useOpsData()
  const theme = settings.theme

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', THEME_COLORS[theme])
  }, [theme])

  const toggleTheme = useCallback(() => {
    const next: ThemeMode = theme === 'night' ? 'day' : 'night'
    void updateSetting('theme', next)
  }, [theme, updateSetting])

  const value = useMemo<ThemeContextValue>(() => ({ theme, toggleTheme }), [theme, toggleTheme])

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext)
  if (!value) throw new Error('useTheme must be used inside <ThemeProvider>')
  return value
}
