import { ArrowLeftRight } from 'lucide-react'

interface InvertToggleProps {
  active: boolean
  onToggle: () => void
}

export function InvertToggle({ active, onToggle }: InvertToggleProps) {
  return (
    <button
      type="button"
      className={`chip-button${active ? ' is-active' : ''}`}
      aria-pressed={active}
      onClick={onToggle}
      title="Invert the drawing image only — pins and labels stay untouched"
    >
      <ArrowLeftRight size={16} aria-hidden="true" />
      <span>Invert Sheet</span>
    </button>
  )
}
