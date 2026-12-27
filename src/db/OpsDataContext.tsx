import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  applyBackup,
  createBackup,
  type BackupFile,
  type BackupMeta,
  type BackupMode,
  type ImportSummary,
  type ParsedBackup,
} from '../lib/backup'
import { normalizeCustomTagId } from '../lib/effectiveTags'
import type { EquipmentType } from '../types/unitData'
import {
  DEFAULT_SETTINGS,
  type CustomTagRow,
  type DbStatus,
  type FieldNoteRow,
  type OpsSettings,
  type PinOverrideRow,
  type PinnedRow,
  type RecentRow,
} from './opsDb'
import * as repo from './opsRepo'
import type { RepoResult } from './opsRepo'

export interface CustomTagInput {
  tag: string
  description: string
  equipmentType: EquipmentType
  sheetId: string
  x: number
  y: number
  loop?: string | null
  service?: string | null
  lineNumber?: string | null
}

export interface OpsDataValue {
  /** `loading` until the first IndexedDB read resolves — the shell never blocks on it. */
  status: 'loading' | DbStatus
  hydrated: boolean
  /** Human-readable storage problem (quota, private mode, …) or null. */
  statusMessage: string | null
  settings: OpsSettings
  recents: RecentRow[]
  pinned: PinnedRow[]
  overrides: PinOverrideRow[]
  notes: FieldNoteRow[]
  customTags: CustomTagRow[]
  photoCount: number
  updateSetting: (key: keyof OpsSettings, value: OpsSettings[keyof OpsSettings]) => Promise<boolean>
  togglePinned: (tag: string) => Promise<void>
  recordRecent: (tag: string) => void
  saveOverride: (
    tag: string,
    sheetId: string,
    x: number,
    y: number,
  ) => Promise<RepoResult<PinOverrideRow>>
  resetOverride: (tag: string, sheetId: string) => Promise<RepoResult<null>>
  saveNote: (tag: string, note: string) => Promise<RepoResult<FieldNoteRow | null>>
  addCustomTag: (input: CustomTagInput) => Promise<RepoResult<CustomTagRow>>
  deleteCustomTag: (tag: string) => Promise<RepoResult<{ photos: number }>>
  exportBackup: (meta: BackupMeta) => Promise<RepoResult<BackupFile>>
  importBackup: (
    backup: ParsedBackup,
    mode: BackupMode,
  ) => Promise<RepoResult<ImportSummary>>
  clearLocalData: () => Promise<RepoResult<null>>
  refresh: () => Promise<void>
  refreshPhotoCount: () => Promise<void>
}

interface OpsState {
  settings: OpsSettings
  recents: RecentRow[]
  pinned: PinnedRow[]
  overrides: PinOverrideRow[]
  notes: FieldNoteRow[]
  customTags: CustomTagRow[]
  photoCount: number
}

const EMPTY_STATE: OpsState = {
  settings: DEFAULT_SETTINGS,
  recents: [],
  pinned: [],
  overrides: [],
  notes: [],
  customTags: [],
  photoCount: 0,
}

const OpsDataContext = createContext<OpsDataValue | null>(null)

function cleanOptional(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function upsertOverride(rows: PinOverrideRow[], next: PinOverrideRow): PinOverrideRow[] {
  const filtered = rows.filter(
    (row) => !(row.tag === next.tag && row.sheetId === next.sheetId),
  )
  return [...filtered, next]
}

function upsertNote(rows: FieldNoteRow[], next: FieldNoteRow): FieldNoteRow[] {
  return [...rows.filter((row) => row.tag !== next.tag), next]
}

export function OpsDataProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<OpsState>(EMPTY_STATE)
  const [status, setStatus] = useState<'loading' | DbStatus>('loading')
  const [hydrated, setHydrated] = useState(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const stateRef = useRef(state)
  const dirtySettingsRef = useRef<Set<string>>(new Set())

  useEffect(() => {
    stateRef.current = state
  }, [state])

  const applySnapshot = useCallback((snapshot: OpsState) => {
    const dirty = dirtySettingsRef.current
    setState((current) => {
      if (dirty.size === 0) return snapshot
      const merged: OpsSettings = { ...snapshot.settings }
      for (const key of dirty) {
        if (key === 'theme') merged.theme = current.settings.theme
        if (key === 'includeInactivePins') {
          merged.includeInactivePins = current.settings.includeInactivePins
        }
      }
      return { ...snapshot, settings: merged }
    })
  }, [])

  const refresh = useCallback(async () => {
    const result = await repo.loadSnapshot()
    if (!result.ok) {
      setStatusMessage(result.error)
      setStatus(typeof indexedDB === 'undefined' ? 'unavailable' : 'error')
      setHydrated(true)
      return
    }
    dirtySettingsRef.current.clear()
    applySnapshot(result.value)
    setStatus('ready')
    setStatusMessage(null)
    setHydrated(true)
  }, [applySnapshot])

  useEffect(() => {
    let cancelled = false
    void repo.loadSnapshot().then((result) => {
      if (cancelled) return
      if (!result.ok) {
        setStatusMessage(result.error)
        setStatus(typeof indexedDB === 'undefined' ? 'unavailable' : 'error')
        setHydrated(true)
        return
      }
      applySnapshot(result.value)
      setStatus('ready')
      setStatusMessage(null)
      setHydrated(true)
    })
    return () => {
      cancelled = true
    }
  }, [applySnapshot])

  const refreshPhotoCount = useCallback(async () => {
    const result = await repo.countPhotos()
    if (result.ok) setState((current) => ({ ...current, photoCount: result.value }))
  }, [])

  const updateSetting = useCallback(
    async (key: keyof OpsSettings, value: OpsSettings[keyof OpsSettings]) => {
      // Optimistic: the UI (theme) flips immediately even if storage is unavailable.
      dirtySettingsRef.current.add(key)
      setState((current) => ({ ...current, settings: { ...current.settings, [key]: value } }))
      const result = await repo.saveSetting(key, value)
      if (!result.ok) {
        setStatusMessage(result.error)
        return false
      }
      return true
    },
    [],
  )

  const togglePinned = useCallback(async (tag: string) => {
    const isPinned = stateRef.current.pinned.some((row) => row.tag === tag)
    const result = await repo.setPinned(tag, !isPinned)
    if (!result.ok) {
      setStatusMessage(result.error)
      return
    }
    setState((current) => ({ ...current, pinned: result.value }))
  }, [])

  const recordRecent = useCallback((tag: string) => {
    void repo.recordRecent(tag).then((result) => {
      if (result.ok) setState((current) => ({ ...current, recents: result.value }))
    })
  }, [])

  const saveOverride = useCallback(async (tag: string, sheetId: string, x: number, y: number) => {
    const result = await repo.putOverride(tag, sheetId, x, y)
    if (result.ok) {
      setState((current) => ({
        ...current,
        overrides: upsertOverride(current.overrides, result.value),
      }))
    } else {
      setStatusMessage(result.error)
    }
    return result
  }, [])

  const resetOverride = useCallback(async (tag: string, sheetId: string) => {
    const result = await repo.deleteOverride(tag, sheetId)
    if (result.ok) {
      setState((current) => ({
        ...current,
        overrides: current.overrides.filter(
          (row) => !(row.tag === tag && row.sheetId === sheetId),
        ),
      }))
    } else {
      setStatusMessage(result.error)
    }
    return result
  }, [])

  const saveNote = useCallback(async (tag: string, note: string) => {
    const result = await repo.saveFieldNote(tag, note)
    if (result.ok) {
      setState((current) => ({
        ...current,
        notes: result.value
          ? upsertNote(current.notes, result.value)
          : current.notes.filter((row) => row.tag !== tag),
      }))
    } else {
      setStatusMessage(result.error)
    }
    return result
  }, [])

  const addCustomTag = useCallback(async (input: CustomTagInput) => {
    const now = Date.now()
    const row: CustomTagRow = {
      tag: normalizeCustomTagId(input.tag),
      description: input.description.trim(),
      equipmentType: input.equipmentType,
      status: 'active',
      sheetId: input.sheetId,
      x: input.x,
      y: input.y,
      loop: cleanOptional(input.loop),
      service: cleanOptional(input.service),
      lineNumber: cleanOptional(input.lineNumber),
      createdAt: now,
      updatedAt: now,
      local: true,
    }
    const result = await repo.addCustomTag(row)
    if (result.ok) {
      setState((current) => ({
        ...current,
        customTags: [...current.customTags, result.value].sort((a, b) =>
          a.tag.localeCompare(b.tag),
        ),
      }))
    } else {
      setStatusMessage(result.error)
    }
    return result
  }, [])

  const deleteCustomTag = useCallback(
    async (tag: string) => {
      const result = await repo.deleteCustomTagCascade(tag)
      if (result.ok) await refresh()
      else setStatusMessage(result.error)
      return result
    },
    [refresh],
  )

  const exportBackup = useCallback(async (meta: BackupMeta) => createBackup(meta), [])

  const importBackup = useCallback(
    async (backup: ParsedBackup, mode: BackupMode) => {
      const result = await applyBackup(backup, mode)
      if (result.ok) await refresh()
      else setStatusMessage(result.error)
      return result
    },
    [refresh],
  )

  const clearLocalData = useCallback(async () => {
    const result = await repo.clearAll()
    if (result.ok) await refresh()
    else setStatusMessage(result.error)
    return result
  }, [refresh])

  const value = useMemo<OpsDataValue>(
    () => ({
      status,
      hydrated,
      statusMessage,
      settings: state.settings,
      recents: state.recents,
      pinned: state.pinned,
      overrides: state.overrides,
      notes: state.notes,
      customTags: state.customTags,
      photoCount: state.photoCount,
      updateSetting,
      togglePinned,
      recordRecent,
      saveOverride,
      resetOverride,
      saveNote,
      addCustomTag,
      deleteCustomTag,
      exportBackup,
      importBackup,
      clearLocalData,
      refresh,
      refreshPhotoCount,
    }),
    [
      status,
      hydrated,
      statusMessage,
      state,
      updateSetting,
      togglePinned,
      recordRecent,
      saveOverride,
      resetOverride,
      saveNote,
      addCustomTag,
      deleteCustomTag,
      exportBackup,
      importBackup,
      clearLocalData,
      refresh,
      refreshPhotoCount,
    ],
  )

  return <OpsDataContext.Provider value={value}>{children}</OpsDataContext.Provider>
}

export function useOpsData(): OpsDataValue {
  const value = useContext(OpsDataContext)
  if (!value) throw new Error('useOpsData must be used inside <OpsDataProvider>')
  return value
}
