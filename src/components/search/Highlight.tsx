import { useMemo } from 'react'
import { matchRanges } from '../../lib/search'

interface HighlightProps {
  text: string
  query: string
}

/** Marks the query tokens inside `text`, tolerant of separators (`pt104` → `PT-104`). */
export function Highlight({ text, query }: HighlightProps) {
  const parts = useMemo(() => {
    const ranges = matchRanges(text, query)
    if (ranges.length === 0) return [{ text, match: false }]
    const out: { text: string; match: boolean }[] = []
    let cursor = 0
    for (const range of ranges) {
      if (range.start > cursor) out.push({ text: text.slice(cursor, range.start), match: false })
      out.push({ text: text.slice(range.start, range.end), match: true })
      cursor = range.end
    }
    if (cursor < text.length) out.push({ text: text.slice(cursor), match: false })
    return out
  }, [text, query])

  if (parts.length === 1 && !parts[0].match) return <>{text}</>

  return (
    <>
      {parts.map((part, index) =>
        part.match ? (
          <mark key={`${index}:${part.text}`} className="search-hit">
            {part.text}
          </mark>
        ) : (
          <span key={`${index}:${part.text}`}>{part.text}</span>
        ),
      )}
    </>
  )
}
