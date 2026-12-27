/**
 * "Download All Sheets Offline": fetch every `manifest.sheets[].file` so the
 * Workbox `CacheFirst` runtime cache (`drawings-v1`, see vite.config.ts) holds
 * them all. A sheet only counts toward `done` when the response is OK.
 */
import { unitDataUrl } from '../data/unitDataUrl'
import type { Sheet } from '../types/unitData'

export interface OfflineFailure {
  sheetId: string
  message: string
}

export interface OfflineProgress {
  total: number
  done: number
  failed: OfflineFailure[]
  current: string | null
}

export interface OfflineResult {
  total: number
  done: number
  failed: OfflineFailure[]
}

export async function downloadSheets(
  sheets: Sheet[],
  onProgress?: (progress: OfflineProgress) => void,
): Promise<OfflineResult> {
  const total = sheets.length
  const failed: OfflineFailure[] = []
  let done = 0
  onProgress?.({ total, done, failed: [], current: null })

  for (const sheet of sheets) {
    onProgress?.({ total, done, failed: [...failed], current: sheet.id })
    try {
      const response = await fetch(unitDataUrl(sheet.file), { cache: 'no-store' })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      // Consume the body so the service-worker cache write has definitely landed.
      await response.arrayBuffer()
      done += 1
    } catch (error) {
      failed.push({
        sheetId: sheet.id,
        message: error instanceof Error ? error.message : 'Download failed',
      })
    }
    onProgress?.({ total, done, failed: [...failed], current: null })
  }

  return { total, done, failed }
}

/** `true` when a service worker is registered and active for this page. */
export async function hasActiveServiceWorker(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return false
  try {
    const registration = await navigator.serviceWorker.getRegistration()
    return Boolean(registration?.active)
  } catch {
    return false
  }
}

/**
 * How many of `sheets` are already in the `drawings-v1` cache. `null` when the
 * Cache Storage API is unavailable (insecure context / dev without SW).
 * The cache name intentionally mirrors the runtime route in vite.config.ts.
 */
export async function countCachedSheets(sheets: Sheet[]): Promise<number | null> {
  if (typeof caches === 'undefined') return null
  try {
    const cache = await caches.open('drawings-v1')
    let count = 0
    for (const sheet of sheets) {
      const url = new URL(unitDataUrl(sheet.file), window.location.origin).href
      const hit = await cache.match(url)
      if (hit) count += 1
    }
    return count
  } catch {
    return null
  }
}

/**
 * Cache Storage can lag a few ms behind the service-worker response, so poll
 * briefly until the expected number of sheets is actually present before
 * reporting the offline counter.
 */
export async function countCachedSheetsSettled(
  sheets: Sheet[],
  expected: number,
  timeoutMs = 2500,
): Promise<number | null> {
  const start = Date.now()
  let count = await countCachedSheets(sheets)
  while (count !== null && count < expected && Date.now() - start < timeoutMs) {
    await new Promise((resolve) => {
      window.setTimeout(resolve, 120)
    })
    count = await countCachedSheets(sheets)
  }
  return count
}
