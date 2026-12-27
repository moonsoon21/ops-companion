import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'

interface BottomSheetProps {
  open: boolean
  title: string
  subtitle?: string
  onClose: () => void
  children: ReactNode
  /** Stack order — later layers must paint above earlier ones. */
  zIndex?: number
  /**
   * Escape is handled once by the shell (topmost layer only), so a buried
   * sheet never closes out of order. `topLayer` also gates initial focus.
   */
  topLayer?: boolean
  /** `modal` centres the panel; `search` keeps the docked sheet below the top bar. */
  variant?: 'sheet' | 'modal' | 'search'
  /** The Search drawer keeps focus in the top-bar input instead of the close button. */
  autoFocusClose?: boolean
}

/**
 * Thumb-zone bottom sheet used for the Sheet Picker, Legend, Settings, Search,
 * Sheet Chooser and the Interlock detail modal. Backdrop taps close it; Esc is
 * routed through the shell's overlay stack so only the top layer reacts.
 */
export function BottomSheet({
  open,
  title,
  subtitle,
  onClose,
  children,
  zIndex,
  topLayer = true,
  variant = 'sheet',
  autoFocusClose = true,
}: BottomSheetProps) {
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    if (autoFocusClose && topLayer) closeRef.current?.focus()
  }, [open, autoFocusClose, topLayer])

  if (!open) return null

  const backdropClass =
    variant === 'modal'
      ? ' sheet-backdrop--modal'
      : variant === 'search'
        ? ' sheet-backdrop--search'
        : ''
  const sheetClass = variant === 'modal' ? ' sheet--modal' : ''

  return (
    <div
      className={`sheet-backdrop${backdropClass}`}
      role="presentation"
      style={zIndex !== undefined ? { zIndex } : undefined}
      onClick={onClose}
    >
      <section
        className={`sheet${sheetClass}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="sheet__header">
          <div className="sheet__titles">
            <h2 className="sheet__title">{title}</h2>
            {subtitle ? <p className="sheet__subtitle">{subtitle}</p> : null}
          </div>
          <button
            ref={closeRef}
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label={`Close ${title}`}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        <div className="sheet__body">{children}</div>
      </section>
    </div>
  )
}
