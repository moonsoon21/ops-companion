import type { ReactNode } from 'react'

/** Fixed header / flexible main / fixed bottom nav, sized to the visual viewport. */
export function AppShell({ children }: { children: ReactNode }) {
  return <div className="app-shell">{children}</div>
}
