import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

interface EmptyStateProps {
  icon: LucideIcon
  title: string
  body: string
  meta?: string[]
  action?: ReactNode
}

export function EmptyState({ icon: Icon, title, body, meta, action }: EmptyStateProps) {
  return (
    <div className="empty-state">
      <span className="empty-state__icon" aria-hidden="true">
        <Icon size={28} strokeWidth={1.75} />
      </span>
      <h2 className="empty-state__title">{title}</h2>
      <p className="empty-state__body">{body}</p>
      {meta && meta.length > 0 ? (
        <ul className="empty-state__meta">
          {meta.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}
      {action ? <div className="empty-state__action">{action}</div> : null}
    </div>
  )
}
