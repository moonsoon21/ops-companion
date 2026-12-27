import { useMemo } from 'react'
import { decodeLineNumber, lineSpecChips } from '../../lib/lineSpec'
import type { Legend, TagRecord } from '../../types/unitData'
import { CopyButton } from './TagBits'

interface LineSpecChipsProps {
  tag: TagRecord
  legend: Legend | null
}

/** Line number with 1-tap copy + decoding chips derived from `legend.json`. */
export function LineSpecChips({ tag, legend }: LineSpecChipsProps) {
  const decoded = useMemo(
    () => decodeLineNumber(tag.lineNumber, legend),
    [tag.lineNumber, legend],
  )
  const chips = useMemo(() => lineSpecChips(decoded), [decoded])

  if (!decoded) {
    return <p className="details-muted">No line number in tags.json.</p>
  }

  return (
    <div className="line-spec">
      <p className="line-spec__number">
        <span className="line-spec__label">Line Number:</span>{' '}
        <span className="line-spec__value">{decoded.raw}</span>
        <CopyButton value={decoded.raw} label="Copy line number" />
      </p>
      {chips.length > 0 ? (
        <p className="line-spec__decoding">
          <span className="line-spec__label">Decoding:</span>
          <span className="line-spec__chips">
            {chips.map((chip) => (
              <span
                key={`${chip.tone}:${chip.label}`}
                className={`line-chip line-chip--${chip.tone}`}
                title={chip.title}
              >
                {chip.label}
              </span>
            ))}
          </span>
        </p>
      ) : null}
      {tag.service ? (
        <p className="line-spec__service">
          <span className="line-spec__label">Service:</span> {tag.service}
        </p>
      ) : null}
    </div>
  )
}
