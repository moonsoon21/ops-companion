import { useMemo } from 'react'
import {
  alarmBarModel,
  alarmSlots,
  normalBandText,
  type AlarmSlot,
} from '../../lib/alarms'
import type { TagRecord } from '../../types/unitData'

interface AlarmRangeBarProps {
  tag: TagRecord
}

function AlarmBox({ slot }: { slot: AlarmSlot }) {
  return (
    <div className={`alarm-box alarm-box--${slot.key.toLowerCase()} is-${slot.kind}`}>
      <span className="alarm-box__key">{slot.key}:</span>
      <strong className="alarm-box__value">{slot.display}</strong>
    </div>
  )
}

/**
 * OPERATING RANGE & ALARMS — LL / L / Normal / H / HH with graceful handling of
 * missing setpoints: absent values render as `—`, `"HOLD"` renders as a muted
 * badge, and the bar is only drawn from finite anchors (never `NaN`).
 */
export function AlarmRangeBar({ tag }: AlarmRangeBarProps) {
  const model = useMemo(() => alarmBarModel(tag), [tag])
  const slots = useMemo(() => alarmSlots(tag), [tag])
  const hasAnyAlarm = slots.some((slot) => slot.kind !== 'missing')
  const slotByKey = new Map(slots.map((slot) => [slot.key, slot]))

  if (!model && !hasAnyAlarm) {
    return (
      <section className="details-section">
        <h2 className="details-section__title">Operating range &amp; alarms</h2>
        <p className="details-muted">No operating range or alarm setpoints in tags.json.</p>
      </section>
    )
  }

  const ll = slotByKey.get('LL')
  const l = slotByKey.get('L')
  const h = slotByKey.get('H')
  const hh = slotByKey.get('HH')

  return (
    <section className="details-section">
      <h2 className="details-section__title">Operating range &amp; alarms</h2>

      {model ? (
        <div className="alarm-bar">
          {model.markerLabel ? (
            <p className="alarm-bar__readout">{model.markerLabel}</p>
          ) : null}
          <div
            className="alarm-bar__track"
            role="img"
            aria-label={`Operating range ${model.minLabel} to ${model.maxLabel}${
              model.markerLabel ? `, current ${model.markerLabel}` : ''
            }`}
          >
            {model.segments.map((segment) => (
              <span
                key={`${segment.tone}:${segment.fromPct}:${segment.toPct}`}
                className={`alarm-bar__seg alarm-bar__seg--${segment.tone}`}
                style={{
                  left: `${segment.fromPct}%`,
                  width: `${Math.max(0, segment.toPct - segment.fromPct)}%`,
                }}
              />
            ))}
            {model.markerPct !== null ? (
              <span className="alarm-bar__marker" style={{ left: `${model.markerPct}%` }} />
            ) : null}
          </div>
          <div className="alarm-bar__scale">
            <span>{model.minLabel}</span>
            <span>{model.maxLabel}</span>
          </div>
        </div>
      ) : null}

      {hasAnyAlarm ? (
        <div className="alarm-boxes">
          {ll ? <AlarmBox slot={ll} /> : null}
          {l ? <AlarmBox slot={l} /> : null}
          <div className="alarm-box alarm-box--normal">
            <span className="alarm-box__key">NORMAL:</span>
            <strong className="alarm-box__value">{normalBandText(tag)}</strong>
          </div>
          {h ? <AlarmBox slot={h} /> : null}
          {hh ? <AlarmBox slot={hh} /> : null}
        </div>
      ) : null}

      {model?.missing ? (
        <p className="details-muted">
          Some setpoints are not defined in tags.json (shown as —).
        </p>
      ) : null}
    </section>
  )
}
