import { Check, Copy } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react'
import { copyText } from '../../lib/clipboard'
import type { FailAction, TagRecord, VerificationStatus } from '../../types/unitData'

/* ---------- Copy button (1-tap copy with honest visual feedback) ---------- */

interface CopyButtonProps {
  value: string
  /** Text announced/visible next to the icon while copied, e.g. `Copied`. */
  label?: string
  className?: string
}

type CopyState = 'idle' | 'copied' | 'failed'

export function CopyButton({ value, label = 'Copy', className }: CopyButtonProps) {
  const [state, setState] = useState<CopyState>('idle')
  const timerRef = useRef<number | null>(null)

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    },
    [],
  )

  const handleCopy = useCallback(
    (event: MouseEvent<HTMLButtonElement>) => {
      // Rows are tappable — copying must never trigger the row action.
      event.stopPropagation()
      void copyText(value).then((ok) => {
        setState(ok ? 'copied' : 'failed')
        if (timerRef.current !== null) window.clearTimeout(timerRef.current)
        timerRef.current = window.setTimeout(() => setState('idle'), 1400)
      })
    },
    [value],
  )

  const text = state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy failed' : null

  return (
    <button
      type="button"
      className={`copy-button${state === 'copied' ? ' is-copied' : ''}${state === 'failed' ? ' is-failed' : ''}${className ? ` ${className}` : ''}`}
      onClick={handleCopy}
      aria-label={`${label} ${value}`}
      title={`${label} ${value}`}
    >
      {state === 'copied' ? (
        <Check size={14} aria-hidden="true" />
      ) : (
        <Copy size={14} aria-hidden="true" />
      )}
      {text ? (
        <span className="copy-button__text" aria-live="polite">
          {text}
        </span>
      ) : null}
    </button>
  )
}

/* ---------- Pills, chips and badges ---------- */

const VERIFICATION_LABELS: Record<VerificationStatus, string> = {
  'source-unverified': 'SOURCE UNVERIFIED',
  'field-verified': 'FIELD-VERIFIED',
  'modified-in-field': 'MODIFIED IN FIELD',
}

export function statusPillText(tag: TagRecord): string {
  const status = (tag.status ?? 'active').toUpperCase()
  const verification = tag.verificationStatus
  return verification ? `${status} — ${VERIFICATION_LABELS[verification]}` : status
}

export function StatusPill({ tag, full = false }: { tag: TagRecord; full?: boolean }) {
  const status = tag.status ?? 'active'
  const verified = Boolean(tag.verificationStatus)
  return (
    <span className={`status-pill status-pill--${status}${verified ? ' is-verified' : ''}`}>
      {full ? statusPillText(tag) : status.toUpperCase()}
    </span>
  )
}

const HAZARD_TONES: Record<string, 'danger' | 'warn'> = {
  h2s: 'danger',
  corrosive: 'danger',
  'caustic/naoh': 'danger',
}

export function hazardTone(hazard: string): 'danger' | 'warn' {
  return HAZARD_TONES[hazard.trim().toLowerCase()] ?? 'warn'
}

export function HazardChip({ hazard }: { hazard: string }) {
  return (
    <span className={`tag-chip tag-chip--${hazardTone(hazard)}`}>{hazard.toUpperCase()}</span>
  )
}

const FAIL_ACTION_LABELS: Record<FailAction, string> = {
  FO: 'Fail Open',
  FC: 'Fail Closed',
  FL: 'Fail Last',
}

export function failActionText(action: FailAction): string {
  return `Fail: ${action} (${FAIL_ACTION_LABELS[action] ?? action})`
}

export function FailActionBadge({ action }: { action: FailAction }) {
  return <span className="tag-chip tag-chip--fail">{failActionText(action)}</span>
}

const TYPE_LABELS: Record<TagRecord['equipmentType'], string> = {
  equipment: 'Equipment',
  instrument: 'Instrument',
  valve: 'Valve',
  interlock: 'Interlock',
}

export function typeLabel(tag: TagRecord): string {
  return TYPE_LABELS[tag.equipmentType] ?? tag.equipmentType
}

export function TypeChip({ tag }: { tag: TagRecord }) {
  return <span className="tag-chip tag-chip--type">{typeLabel(tag)}</span>
}

/* ---------- LOCAL badge (IndexedDB-only custom tag) ---------- */

/**
 * Marks a user-added local tag. Cyan + square, never the accent orange, so it
 * can never be confused with an official `tags.json` record.
 */
export function LocalBadge({ compact = false }: { compact?: boolean }) {
  return (
    <span
      className={`local-badge${compact ? ' local-badge--compact' : ''}`}
      title="Local tag — added on this device, not in tags.json"
    >
      LOCAL
    </span>
  )
}
