import type { TagRecord } from '../types/unitData'
import { assetCategory, type AssetCategoryFilter } from './catalog'

/** Lowercase + strip every separator (spaces, hyphens, quotes, slashes). */
export function stripSeparators(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '')
}

/**
 * Prefix-insensitive tag-ID normalization: strip separators, then drop a
 * leading numeric unit prefix (`100-`, `10-`, …) when a letter follows, so
 * `100-PT-104` → `pt104` while a bare loop `104` stays `104`.
 */
export function normalizeTagId(value: string): string {
  return stripSeparators(value).replace(/^\d+(?=[a-z])/, '')
}

export interface QueryToken {
  /** Separator-stripped token — used for line numbers, text and interlocks. */
  plain: string
  /** Unit-prefix-stripped token — used for tag IDs, altTags and loops. */
  id: string
}

/**
 * Split on whitespace first, then normalize each token. The leading-unit strip
 * is only applied to `id` (tag-ID matching), never to `plain`, so a pipe size
 * like `8"` inside a line number stays distinct.
 */
export function tokenizeQuery(query: string): QueryToken[] {
  return query
    .trim()
    .split(/\s+/)
    .map((raw) => raw.trim())
    .filter(Boolean)
    .map((raw) => {
      const plain = stripSeparators(raw)
      return { plain, id: plain.replace(/^\d+(?=[a-z])/, '') }
    })
    .filter((token) => token.plain.length > 0)
}

export interface SearchDoc {
  tag: TagRecord
  /** Original pack order — stable tie-break so results never shuffle. */
  order: number
  tagId: string
  tagPlain: string[]
  altIds: string[]
  loopPlain: string
  linePlain: string
  interlockPlain: string[]
  textPlain: string[]
}

export function buildSearchIndex(tags: TagRecord[]): SearchDoc[] {
  return tags.map((tag, order) => ({
    tag,
    order,
    tagId: normalizeTagId(tag.tag ?? ''),
    tagPlain: [tag.tag, ...(tag.altTags ?? [])]
      .filter((value): value is string => typeof value === 'string' && value.length > 0)
      .map(stripSeparators),
    altIds: (tag.altTags ?? []).map((alt) => normalizeTagId(alt)),
    loopPlain: stripSeparators(tag.loop ?? ''),
    linePlain: stripSeparators(tag.lineNumber ?? ''),
    interlockPlain: (tag.interlocks ?? []).map(stripSeparators),
    textPlain: [tag.description, tag.service, tag.subtype, ...(tag.keywords ?? [])]
      .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
      .map(stripSeparators),
  }))
}

/**
 * Linked-interlock matching. Letter tokens (`i1040`, `i-1040`, `i10`) match
 * anywhere in the ID; a bare numeric fragment must be the complete interlock
 * number, so typing `104` (loop) does not drag in every `I-1040` tag while
 * `1040` still finds them.
 */
function interlockMatches(value: string, token: QueryToken): boolean {
  if (!token.plain || !value.includes(token.plain)) return false
  if (/[a-z]/.test(token.plain)) return true
  const digits = value.replace(/[^0-9]/g, '')
  return digits.length > 0 && digits === token.plain
}

/** Rank of the best field a token matches (0 = best), or null when nothing matches. */
function matchToken(doc: SearchDoc, token: QueryToken): number | null {
  if (token.id && doc.tagId === token.id) return 0
  if (token.id && doc.tagId.startsWith(token.id)) return 1
  if (token.id && doc.tagId.includes(token.id)) return 2
  if (token.id && doc.altIds.some((alt) => alt.includes(token.id))) return 3
  if (token.plain && doc.tagPlain.some((value) => value.includes(token.plain))) return 4
  if (token.plain && doc.loopPlain && doc.loopPlain === token.plain) return 5
  if (token.plain && doc.linePlain.includes(token.plain)) return 6
  if (token.plain && doc.interlockPlain.some((value) => interlockMatches(value, token))) return 7
  if (token.plain && doc.textPlain.some((value) => value.includes(token.plain))) return 8
  return null
}

export interface SearchOptions {
  category?: AssetCategoryFilter
  includeInactive?: boolean
}

/**
 * Token-AND fuzzy search: every token must match at least one field. An empty
 * query lists every eligible tag in pack order (no auto-jump anywhere — the
 * operator always taps a result).
 */
export function searchTags(
  docs: SearchDoc[],
  query: string,
  options: SearchOptions = {},
): TagRecord[] {
  const { category = 'all', includeInactive = false } = options
  const tokens = tokenizeQuery(query)
  const scored: { doc: SearchDoc; score: number }[] = []

  for (const doc of docs) {
    const { tag } = doc
    if (!includeInactive && tag.status !== 'active') continue
    if (category !== 'all' && assetCategory(tag) !== category) continue
    if (tokens.length === 0) {
      scored.push({ doc, score: 0 })
      continue
    }
    let score = 0
    let matched = true
    for (const token of tokens) {
      const rank = matchToken(doc, token)
      if (rank === null) {
        matched = false
        break
      }
      score += rank
    }
    if (matched) scored.push({ doc, score })
  }

  scored.sort((a, b) => a.score - b.score || a.doc.order - b.doc.order)
  return scored.map((entry) => entry.doc.tag)
}

export interface MatchRange {
  start: number
  end: number
}

/**
 * Ranges of `text` matched by the query tokens, tolerant of separators
 * (`pt104` highlights `PT-104`, `104` highlights the `104` in `PT-104`).
 */
export function matchRanges(text: string, query: string): MatchRange[] {
  const tokens = tokenizeQuery(query)
  if (tokens.length === 0 || !text) return []
  const raw: MatchRange[] = []
  for (const token of tokens) {
    const candidates = token.id && token.id !== token.plain ? [token.id, token.plain] : [token.plain]
    for (const candidate of candidates) {
      if (!candidate) continue
      const pattern = candidate.split('').join('[^a-z0-9]*')
      const regex = new RegExp(pattern, 'ig')
      let match: RegExpExecArray | null
      while ((match = regex.exec(text)) !== null) {
        if (match[0].length === 0) {
          regex.lastIndex += 1
          continue
        }
        raw.push({ start: match.index, end: match.index + match[0].length })
      }
    }
  }
  if (raw.length === 0) return []
  raw.sort((a, b) => a.start - b.start || b.end - a.end)
  const merged: MatchRange[] = [raw[0]]
  for (const range of raw.slice(1)) {
    const last = merged[merged.length - 1]
    if (range.start <= last.end) last.end = Math.max(last.end, range.end)
    else merged.push({ ...range })
  }
  return merged
}
