import type { AlarmLimits, AlarmValue, NormalRange, TagRecord } from '../types/unitData'

export type AlarmKey = keyof AlarmLimits
export const ALARM_KEYS: AlarmKey[] = ['LL', 'L', 'H', 'HH']

export type AlarmSlotKind = 'number' | 'hold' | 'missing'

export interface AlarmSlot {
  key: AlarmKey
  kind: AlarmSlotKind
  /** Compact value for cards/rows: `1.4`, `HOLD` or `—`. */
  short: string
  /** Full value for the details screen: `1.4 kg/cm2g`, `HOLD` or `—`. */
  display: string
}

export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '—'
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100)
}

function unitOf(range: NormalRange | null | undefined): string {
  return typeof range?.unit === 'string' ? range.unit.trim() : ''
}

function numeric(value: AlarmValue | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/** One alarm box: a number, the string `"HOLD"` (muted badge), or `—`. Never `NaN`. */
export function alarmSlot(tag: TagRecord, key: AlarmKey): AlarmSlot {
  const raw: AlarmValue | undefined = tag.alarms?.[key]
  const unit = unitOf(tag.normalRange)
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const short = formatNumber(raw)
    return { key, kind: 'number', short, display: unit ? `${short} ${unit}` : short }
  }
  if (raw === 'HOLD') return { key, kind: 'hold', short: 'HOLD', display: 'HOLD' }
  return { key, kind: 'missing', short: '—', display: '—' }
}

export function alarmSlots(tag: TagRecord): AlarmSlot[] {
  return ALARM_KEYS.map((key) => alarmSlot(tag, key))
}

/** `1.8 kg/cm2g (1.5 – 2.1)` — null when the record has nothing to show. */
export function normalRangeText(tag: TagRecord): string | null {
  const range = tag.normalRange
  if (!range) return null
  const unit = unitOf(range)
  const value = typeof range.value === 'number' && Number.isFinite(range.value) ? formatNumber(range.value) : null
  const min = typeof range.min === 'number' && Number.isFinite(range.min) ? formatNumber(range.min) : null
  const max = typeof range.max === 'number' && Number.isFinite(range.max) ? formatNumber(range.max) : null
  const band = min && max ? `${min} – ${max}` : min ? `≥ ${min}` : max ? `≤ ${max}` : null
  const suffix = unit ? ` ${unit}` : ''
  if (value && band) return `${value}${suffix} (${band})`
  if (value) return `${value}${suffix}`
  if (band) return `${band}${suffix}`
  return null
}

/** `1.8 kg/cm2g` — the current value only (search rows and cards). */
export function normalValueText(tag: TagRecord): string | null {
  const range = tag.normalRange
  if (!range || typeof range.value !== 'number' || !Number.isFinite(range.value)) return null
  const unit = unitOf(range)
  const value = formatNumber(range.value)
  return unit ? `${value} ${unit}` : value
}

/** `1.5 – 2.1 kg/cm2g` for the NORMAL box, `1.8 kg/cm2g` when only a value exists. */
export function normalBandText(tag: TagRecord): string {
  const range = tag.normalRange
  if (!range) return '—'
  const unit = unitOf(range)
  const suffix = unit ? ` ${unit}` : ''
  const min = typeof range.min === 'number' && Number.isFinite(range.min) ? formatNumber(range.min) : null
  const max = typeof range.max === 'number' && Number.isFinite(range.max) ? formatNumber(range.max) : null
  const value = typeof range.value === 'number' && Number.isFinite(range.value) ? formatNumber(range.value) : null
  if (min && max) return `${min} – ${max}${suffix}`
  if (value) return `${value}${suffix}`
  if (min) return `≥ ${min}${suffix}`
  if (max) return `≤ ${max}${suffix}`
  return '—'
}

export interface BarSegment {
  tone: 'ok' | 'warn' | 'danger'
  fromPct: number
  toPct: number
}

export interface AlarmBarModel {
  segments: BarSegment[]
  markerPct: number | null
  markerLabel: string | null
  minLabel: string
  maxLabel: string
  /** True when any of LL / L / H / HH is not a number (missing or `HOLD`). */
  missing: boolean
  hasAnyAlarm: boolean
}

/**
 * Horizontal LL/L/Normal/H/HH bar. Built only from finite anchors, so a
 * missing setpoint removes its zone instead of producing `NaN` math; returns
 * null when the tag has no numeric range at all.
 */
export function alarmBarModel(tag: TagRecord): AlarmBarModel | null {
  const range = tag.normalRange
  const ll = numeric(tag.alarms?.LL)
  const l = numeric(tag.alarms?.L)
  const h = numeric(tag.alarms?.H)
  const hh = numeric(tag.alarms?.HH)
  const normalMin = typeof range?.min === 'number' && Number.isFinite(range.min) ? range.min : null
  const normalMax = typeof range?.max === 'number' && Number.isFinite(range.max) ? range.max : null
  const normalValue = typeof range?.value === 'number' && Number.isFinite(range.value) ? range.value : null

  const anchors = [ll, l, normalMin, normalMax, normalValue, h, hh].filter(
    (value): value is number => value !== null,
  )
  if (anchors.length === 0) return null

  let lo = Math.min(...anchors)
  let hi = Math.max(...anchors)
  if (lo === hi) {
    lo -= 1
    hi += 1
  }
  const pad = (hi - lo) * 0.08
  lo -= pad
  hi += pad
  const span = hi - lo
  const toPct = (value: number) => Math.min(100, Math.max(0, ((value - lo) / span) * 100))

  const segments: BarSegment[] = []
  const pushSegment = (tone: BarSegment['tone'], from: number | null, to: number | null) => {
    if (from === null || to === null || !(to > from)) return
    segments.push({ tone, fromPct: toPct(from), toPct: toPct(to) })
  }

  const lowAnchor = l ?? ll
  const highAnchor = h ?? hh
  pushSegment('danger', lo, lowAnchor)
  pushSegment('warn', l, normalMin)
  pushSegment('ok', normalMin, normalMax)
  pushSegment('warn', normalMax, h)
  pushSegment('danger', highAnchor, hi)

  const unit = unitOf(range)
  const suffix = unit ? ` ${unit}` : ''
  return {
    segments,
    markerPct: normalValue !== null ? toPct(normalValue) : null,
    markerLabel: normalValue !== null ? `${formatNumber(normalValue)}${suffix}` : null,
    minLabel: `${formatNumber(lo)}${suffix}`,
    maxLabel: `${formatNumber(hi)}${suffix}`,
    missing: ll === null || l === null || h === null || hh === null,
    hasAnyAlarm: ll !== null || l !== null || h !== null || hh !== null,
  }
}
