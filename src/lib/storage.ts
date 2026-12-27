/** `navigator.storage` helpers for the Settings modal — absent-safe everywhere. */

export interface StorageInfo {
  supported: boolean
  usage: number | null
  quota: number | null
  persisted: boolean | null
}

function storageManager(): StorageManager | null {
  if (typeof navigator === 'undefined') return null
  const manager = navigator.storage
  return manager && typeof manager === 'object' ? manager : null
}

export async function readStorageInfo(): Promise<StorageInfo> {
  const manager = storageManager()
  if (!manager) return { supported: false, usage: null, quota: null, persisted: null }
  let usage: number | null = null
  let quota: number | null = null
  let persisted: boolean | null = null
  try {
    if (typeof manager.estimate === 'function') {
      const estimate = await manager.estimate()
      usage = typeof estimate.usage === 'number' ? estimate.usage : null
      quota = typeof estimate.quota === 'number' ? estimate.quota : null
    }
    if (typeof manager.persisted === 'function') {
      persisted = await manager.persisted()
    }
  } catch (error) {
    console.warn('[storage] estimate failed', error)
  }
  return { supported: true, usage, quota, persisted }
}

/** `true` granted, `false` denied, `null` when the API is unavailable. */
export async function requestPersistence(): Promise<boolean | null> {
  const manager = storageManager()
  if (!manager || typeof manager.persist !== 'function') return null
  try {
    return await manager.persist()
  } catch (error) {
    console.warn('[storage] persist failed', error)
    return null
  }
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes < 1024) return `${Math.round(bytes)} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let index = 0
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024
    index += 1
  }
  const digits = value >= 100 ? 0 : value >= 10 ? 1 : 2
  return `${value.toFixed(digits)} ${units[index]}`
}
