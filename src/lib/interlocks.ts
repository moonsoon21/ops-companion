import type { Interlock, TagRecord } from '../types/unitData'

export function interlockById(interlocks: Interlock[], id: string): Interlock | null {
  return interlocks.find((interlock) => interlock.id === id) ?? null
}

export interface ResolvedInterlocks {
  found: Interlock[]
  /** IDs referenced by the tag that are absent from `interlocks.json`. */
  missing: string[]
}

export function resolveInterlocks(tag: TagRecord, interlocks: Interlock[]): ResolvedInterlocks {
  const found: Interlock[] = []
  const missing: string[] = []
  for (const id of tag.interlocks ?? []) {
    const record = interlockById(interlocks, id)
    if (record) found.push(record)
    else missing.push(id)
  }
  return { found, missing }
}

/** Compact one-line summary for cards/rows: `I-1040`, `I-1040, I-2010` or `—`. */
export function interlockSummary(tag: TagRecord): string {
  const ids = (tag.interlocks ?? []).filter((id) => typeof id === 'string' && id.length > 0)
  return ids.length > 0 ? ids.join(', ') : '—'
}
