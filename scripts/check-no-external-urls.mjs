#!/usr/bin/env node
/**
 * Zero-external-URL gate (air-gapped rule, .clinerules/01-architecture.md).
 *
 * Scans index.html, src/ and dist/ for http(s) URLs and fails (exit 1) unless
 * EVERY match is pinned in EXACT_ALLOWLIST below as an exact URL string.
 * Domain-level wildcards are deliberately not supported: a new CDN reference
 * must fail loudly and be triaged, never slipped through by a broad rule.
 *
 * Run: npm run verify:urls
 */
import { readdir, readFile, stat } from 'node:fs/promises'
import { extname, join, relative, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const TARGETS = ['index.html', 'src', 'dist']
const TEXT_EXTENSIONS = new Set([
  '.html',
  '.js',
  '.mjs',
  '.css',
  '.json',
  '.webmanifest',
  '.svg',
  '.ts',
  '.tsx',
  '.txt',
])
const SKIP_DIRS = new Set(['node_modules', '.git'])

/**
 * Exact URL strings that are known NON-REQUESTS inside bundled code.
 * Keep this list short, exact, and justified — never add a domain or prefix.
 */
const EXACT_ALLOWLIST = new Map([
  // SVG / XML namespace identifiers — strings, never fetched
  ['http://www.w3.org/2000/svg', 'SVG XML namespace (Leaflet SVG pane, lucide/React <svg xmlns>)'],
  ['http://www.w3.org/1999/xlink', 'XLink XML namespace (Leaflet <use>/xlink)'],
  ['http://www.w3.org/1998/Math/MathML', 'MathML XML namespace (React DOM SVG/MathML support)'],
  ['http://www.w3.org/XML/1998/namespace', 'XML namespace identifier (React DOM)'],
  // Third-party strings that are text only — never requested at runtime
  [
    'https://react.dev/errors/',
    'React production error-message link prefix (concatenated with an error code, never fetched)',
  ],
  [
    'https://leafletjs.com',
    'Leaflet attribution-control href, dead code because attributionControl is disabled',
  ],
  [
    'https://bit.ly/wb-precache',
    'Workbox console.warn text for precaching entries without revisions',
  ],
  [
    'https://tinyurl.com/y2uuvskb',
    'Dexie error text, never fetched',
  ],
  [
    'http://bit.ly/2kdckMn',
    'Dexie error text, never fetched',
  ],
])

const URL_PATTERN = /https?:\/\/[^\s"'`<>)\\]*/gi

async function collectFiles(target) {
  const absolute = join(ROOT, target)
  let info
  try {
    info = await stat(absolute)
  } catch {
    return []
  }
  if (info.isFile()) return [absolute]

  const out = []
  const entries = await readdir(absolute, { withFileTypes: true })
  for (const entry of entries) {
    if (entry.name.startsWith('.') && entry.name !== '.') continue
    const childPath = join(absolute, entry.name)
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue
      out.push(...(await collectFiles(relative(ROOT, childPath))))
    } else if (entry.isFile() && TEXT_EXTENSIONS.has(extname(entry.name).toLowerCase())) {
      out.push(childPath)
    }
  }
  return out
}

function cleanUrl(raw) {
  // Trailing sentence punctuation is not part of the URL itself.
  return raw.replace(/[.,;:]+$/, '')
}

const files = []
for (const target of TARGETS) files.push(...(await collectFiles(target)))
if (files.length === 0) {
  console.error('verify:urls — no files found to scan')
  process.exit(1)
}

const found = []
for (const file of files) {
  const text = await readFile(file, 'utf8')
  const lines = text.split(/\r?\n/)
  lines.forEach((line, index) => {
    URL_PATTERN.lastIndex = 0
    let match
    while ((match = URL_PATTERN.exec(line)) !== null) {
      found.push({
        file: relative(ROOT, file),
        line: index + 1,
        url: cleanUrl(match[0]),
      })
    }
  })
}

const violations = found.filter((entry) => !EXACT_ALLOWLIST.has(entry.url))
const allowed = found.filter((entry) => EXACT_ALLOWLIST.has(entry.url))

const scannedDist = files.some((file) => relative(ROOT, file).startsWith(`dist${join('/')}`))
if (!scannedDist) {
  console.warn('verify:urls — dist/ not found (run `npm run build` first); scanned index.html + src/ only')
}

console.log(`verify:urls — scanned ${files.length} files (${TARGETS.join(', ')})`)

if (allowed.length > 0) {
  const grouped = new Map()
  for (const entry of allowed) {
    const bucket = grouped.get(entry.url) ?? { count: 0, first: entry }
    bucket.count += 1
    grouped.set(entry.url, bucket)
  }
  console.log(`allowed (${allowed.length} matches, ${grouped.size} pinned URL strings):`)
  for (const [url, bucket] of grouped) {
    console.log(
      `  ✓ ${url} ×${bucket.count}  ← ${EXACT_ALLOWLIST.get(url)} [first: ${bucket.first.file}:${bucket.first.line}]`,
    )
  }
}

if (violations.length > 0) {
  console.error(`EXTERNAL URLS FOUND (${violations.length}) — air-gapped rule violated:`)
  for (const entry of violations) {
    console.error(`  ✗ ${entry.url}  [${entry.file}:${entry.line}]`)
  }
  process.exit(1)
}

console.log('OK — no external http(s) URLs outside the exact allowlist.')
