import type { Interlock, Legend, Manifest, TagRecord } from '../types/unitData'
import { unitDataUrl } from './unitDataUrl'

export interface UnitData {
  manifest: Manifest
  tags: TagRecord[]
  interlocks: Interlock[]
  legend: Legend
}

async function fetchJson(path: string): Promise<unknown> {
  const url = unitDataUrl(path)
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`${path} → HTTP ${response.status}`)
  }
  try {
    return (await response.json()) as unknown
  } catch {
    throw new Error(`${path} is not valid JSON`)
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Load the swappable synthetic data pack from `public/unit-data/`.
 * Same-origin fetches only; every file is validated just enough to fail with a
 * readable message instead of a blank screen.
 */
export async function loadUnitData(): Promise<UnitData> {
  const [manifestRaw, tagsRaw, interlocksRaw, legendRaw] = await Promise.all([
    fetchJson('manifest.json'),
    fetchJson('tags.json'),
    fetchJson('interlocks.json'),
    fetchJson('legend.json'),
  ])

  if (!isRecord(manifestRaw)) throw new Error('manifest.json must be an object')
  const manifest = manifestRaw as unknown as Manifest
  if (!Array.isArray(manifest.sheets)) {
    throw new Error('manifest.json is missing a sheets[] array')
  }
  if (typeof manifest.unitName !== 'string' || typeof manifest.unitCode !== 'string') {
    throw new Error('manifest.json is missing unitName / unitCode')
  }

  if (!Array.isArray(tagsRaw)) throw new Error('tags.json must be an array of tag records')
  if (!Array.isArray(interlocksRaw)) throw new Error('interlocks.json must be an array')
  if (!isRecord(legendRaw)) throw new Error('legend.json must be an object')

  const legend = legendRaw as unknown as Legend

  return {
    manifest,
    tags: tagsRaw as TagRecord[],
    interlocks: interlocksRaw as Interlock[],
    legend: {
      fluids: isRecord(legend.fluids) ? legend.fluids : {},
      insulation: isRecord(legend.insulation) ? legend.insulation : {},
      isaPrefixes: isRecord(legend.isaPrefixes) ? legend.isaPrefixes : {},
    },
  }
}
