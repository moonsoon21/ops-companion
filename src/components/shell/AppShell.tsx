import type { ReactNode } from 'react'

interface AppShellProps {
  children: ReactNode
  /** Kind of the topmost overlay layer — lifts the top bar above a search backdrop. */
  topLayer?: string | null
}

/** Fixed header / flexible main / fixed bottom nav, sized to the visual viewport. */
export function AppShell({ children, topLayer = null }: AppShellProps) {
  return (
    <div className="app-shell" data-top-layer={topLayer ?? undefined}>
      {children}
    </div>
  )
}
