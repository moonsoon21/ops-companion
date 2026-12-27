import { Info } from 'lucide-react'
import { useEffect } from 'react'

interface PhaseNoticeProps {
  /** 3D mesh name when the tag has one (`location.meshName`); null-safe. */
  meshName: string | null | undefined
  onDismiss: () => void
  /** Auto-clear delay in ms (default 3200). */
  timeout?: number
}

/**
 * Stubbed "LOCATE IN 3D" notice. The Three.js viewer is Phase 2, so the button
 * explains what will happen instead of pretending to work — and never renders
 * `mesh null` when the tag has no mesh.
 */
export function PhaseNotice({ meshName, onDismiss, timeout = 3200 }: PhaseNoticeProps) {
  useEffect(() => {
    const timer = window.setTimeout(onDismiss, timeout)
    return () => window.clearTimeout(timer)
  }, [onDismiss, timeout])

  const mesh = typeof meshName === 'string' && meshName.trim().length > 0 ? meshName.trim() : null

  return (
    <p className="phase-notice" role="status" aria-live="polite">
      <Info size={14} aria-hidden="true" />
      <span>
        LOCATE IN 3D arrives in Phase 2 —{' '}
        {mesh ? `will fly to mesh ${mesh}` : 'no 3D mesh for this tag'}.
      </span>
    </p>
  )
}
