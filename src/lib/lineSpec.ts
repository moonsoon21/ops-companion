import type { Legend } from '../types/unitData'

export interface DecodedLine {
  raw: string
  parsed: boolean
  size: string | null
  fluidCode: string | null
  fluidMeaning: string | null
  sequence: string | null
  suffixCode: string | null
  suffixMeaning: string | null
  suffixKind: 'insulation' | 'spec' | null
}

/** `8"-HC-1002-CS` → size 8" / fluid HC / sequence 1002 / suffix CS. */
const LINE_PATTERN =
  /^(\d+(?:\.\d+)?)\s*(?:"|”)?\s*[- ]?\s*([A-Za-z]{1,3})\s*[- ]\s*(\d+[A-Za-z]?)\s*[- ]\s*([A-Za-z]{1,3})$/

function lookup(map: Record<string, string> | undefined, code: string): string | null {
  if (!map) return null
  if (typeof map[code] === 'string') return map[code]
  const upper = code.toUpperCase()
  if (typeof map[upper] === 'string') return map[upper]
  const key = Object.keys(map).find((entry) => entry.toUpperCase() === upper)
  const meaning = key ? map[key] : undefined
  return typeof meaning === 'string' ? meaning : null
}

/**
 * Decode a line number with the fluid and insulation maps from `legend.json`.
 * Unknown codes are kept verbatim (never invented); an unparseable line number
 * still returns a `parsed: false` record so the caller can show it raw.
 */
export function decodeLineNumber(
  lineNumber: string | null | undefined,
  legend: Legend | null,
): DecodedLine | null {
  const raw = typeof lineNumber === 'string' ? lineNumber.trim() : ''
  if (!raw) return null
  const match = LINE_PATTERN.exec(raw)
  if (!match) {
    return {
      raw,
      parsed: false,
      size: null,
      fluidCode: null,
      fluidMeaning: null,
      sequence: null,
      suffixCode: null,
      suffixMeaning: null,
      suffixKind: null,
    }
  }
  const [, size, fluidCode, sequence, suffixCode] = match
  const fluidMeaning = lookup(legend?.fluids, fluidCode)
  const insulation = lookup(legend?.insulation, suffixCode)
  return {
    raw,
    parsed: true,
    size: `${size}"`,
    fluidCode: fluidCode.toUpperCase(),
    fluidMeaning,
    sequence,
    suffixCode: suffixCode.toUpperCase(),
    suffixMeaning: insulation,
    suffixKind: insulation ? 'insulation' : 'spec',
  }
}

export interface LineSpecChip {
  label: string
  title: string
  tone: 'neutral' | 'size' | 'fluid' | 'spec'
}

export function lineSpecChips(decoded: DecodedLine | null): LineSpecChip[] {
  if (!decoded) return []
  if (!decoded.parsed) {
    return [{ label: decoded.raw, title: 'Line number (not decoded)', tone: 'neutral' }]
  }
  const chips: LineSpecChip[] = []
  if (decoded.size) chips.push({ label: decoded.size, title: 'Nominal pipe size', tone: 'size' })
  if (decoded.fluidCode) {
    chips.push({
      label: decoded.fluidMeaning ?? decoded.fluidCode,
      title: decoded.fluidMeaning
        ? `Fluid code ${decoded.fluidCode} — legend.json`
        : `Fluid code ${decoded.fluidCode} (not in legend.json)`,
      tone: 'fluid',
    })
  }
  if (decoded.suffixCode) {
    chips.push({
      label: decoded.suffixMeaning ?? decoded.suffixCode,
      title: decoded.suffixMeaning
        ? `Insulation code ${decoded.suffixCode} — legend.json`
        : `Spec code ${decoded.suffixCode} (not in legend.json)`,
      tone: 'spec',
    })
  }
  return chips
}
