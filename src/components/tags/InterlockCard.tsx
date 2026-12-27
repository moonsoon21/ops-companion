import { ChevronRight, Lock } from 'lucide-react'
import type { Interlock } from '../../types/unitData'

interface InterlockCardProps {
  interlock: Interlock
  onOpen: () => void
}

/** Compact interlock summary inside Tag Details — tap opens the Interlock modal. */
export function InterlockCard({ interlock, onOpen }: InterlockCardProps) {
  return (
    <button
      type="button"
      className="interlock-card"
      onClick={onOpen}
      aria-label={`Open interlock ${interlock.id}`}
    >
      <span className="interlock-card__head">
        <Lock size={14} aria-hidden="true" />
        <strong>Interlock {interlock.id}</strong>
        <ChevronRight size={16} aria-hidden="true" className="interlock-card__chevron" />
      </span>
      <span className="interlock-card__row">
        <span className="interlock-card__key">Trigger:</span> {interlock.trigger}
      </span>
      <span className="interlock-card__row">
        <span className="interlock-card__key">Voting:</span> {interlock.voting}
        <span className="interlock-card__sep">·</span>
        <span className="interlock-card__key">Sheet:</span> {interlock.sourceSheet}
      </span>
      <span className="interlock-card__actions">
        <span className="interlock-card__key">Actions:</span>
        <span className="interlock-card__list">
          {(interlock.actions ?? []).map((action) => (
            <span key={action} className="interlock-card__action">
              • {action}
            </span>
          ))}
        </span>
      </span>
    </button>
  )
}
