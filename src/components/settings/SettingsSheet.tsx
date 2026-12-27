import { CloudDownload, Database, Download, HardDrive, RefreshCw, Trash2, Upload } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { useOpsData } from '../../db/OpsDataContext'
import type { Manifest } from '../../types/unitData'
import {
  parseBackup,
  type BackupMode,
  type ImportSummary,
  type ParsedBackup,
} from '../../lib/backup'
import {
  countCachedSheets,
  countCachedSheetsSettled,
  downloadSheets,
  hasActiveServiceWorker,
  type OfflineProgress,
  type OfflineResult,
} from '../../lib/offlineSheets'
import { formatBytes, readStorageInfo, requestPersistence, type StorageInfo } from '../../lib/storage'
import { BottomSheet } from '../common/BottomSheet'

interface SettingsSheetProps {
  open: boolean
  manifest: Manifest | null
  sourceRev: string | null
  onClose: () => void
  zIndex: number
  topLayer: boolean
}

function backupFileName(unitCode: string | null): string {
  const safeUnit = (unitCode ?? 'unit').replace(/[^a-z0-9-]+/gi, '-')
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`
  return `ops-companion-${safeUnit}-${stamp}.json`
}

function summaryText(summary: ImportSummary): string {
  const parts = [
    `${summary.fieldNotes} note${summary.fieldNotes === 1 ? '' : 's'}`,
    `${summary.photos} photo${summary.photos === 1 ? '' : 's'}`,
    `${summary.customTags} local tag${summary.customTags === 1 ? '' : 's'}`,
    `${summary.pinOverrides} pin override${summary.pinOverrides === 1 ? '' : 's'}`,
    `${summary.pinned} pinned`,
    `${summary.recents} recent`,
    `${summary.settings} setting${summary.settings === 1 ? '' : 's'}`,
  ]
  return `Imported (${summary.mode}): ${parts.join(' · ')}`
}

/** 5s grace before revoking the export blob URL — mobile browsers truncate otherwise. */
const EXPORT_REVOKE_DELAY_MS = 5000

/**
 * Settings (Phase 1C): offline sheet download, storage status + persistent
 * storage, 1-tap JSON backup export/import (merge or replace), and Clear Local
 * Data with a two-step confirmation. Nothing here touches a browser key-value
 * store; every write goes through Dexie.
 */
export function SettingsSheet({
  open,
  manifest,
  sourceRev,
  onClose,
  zIndex,
  topLayer,
}: SettingsSheetProps) {
  const ops = useOpsData()
  const sheets = useMemo(() => manifest?.sheets ?? [], [manifest])

  const [offlineBusy, setOfflineBusy] = useState(false)
  const [progress, setProgress] = useState<OfflineProgress | null>(null)
  const [offlineResult, setOfflineResult] = useState<OfflineResult | null>(null)
  const [offlineError, setOfflineError] = useState<string | null>(null)
  const [cachedCount, setCachedCount] = useState<number | null>(null)
  const [swActive, setSwActive] = useState<boolean | null>(null)

  const [storage, setStorage] = useState<StorageInfo | null>(null)
  const [persisting, setPersisting] = useState(false)
  const [persistNote, setPersistNote] = useState<string | null>(null)

  const [exporting, setExporting] = useState(false)
  const [exportMessage, setExportMessage] = useState<string | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [pendingImport, setPendingImport] = useState<ParsedBackup | null>(null)
  const [importBusy, setImportBusy] = useState(false)
  const [importMessage, setImportMessage] = useState<string | null>(null)
  const [importErrorFromApply, setImportErrorFromApply] = useState<string | null>(null)

  const [clearStep, setClearStep] = useState<0 | 1>(0)
  const [clearing, setClearing] = useState(false)
  const [clearMessage, setClearMessage] = useState<string | null>(null)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const timersRef = useRef<number[]>([])

  useEffect(
    () => () => {
      for (const timer of timersRef.current) window.clearTimeout(timer)
      timersRef.current = []
    },
    [],
  )

  const refreshStorage = useCallback(async () => {
    setStorage(await readStorageInfo())
    setCachedCount(await countCachedSheets(sheets))
    setSwActive(await hasActiveServiceWorker())
  }, [sheets])

  // Reset transient panels whenever the sheet is opened; re-read storage.
  useEffect(() => {
    if (!open) return
    setProgress(null)
    setOfflineResult(null)
    setOfflineError(null)
    setOfflineBusy(false)
    setExportMessage(null)
    setExportError(null)
    setImportError(null)
    setImportMessage(null)
    setImportErrorFromApply(null)
    setPendingImport(null)
    setClearStep(0)
    setClearMessage(null)
    setPersistNote(null)
    void refreshStorage()
  }, [open, refreshStorage])

  const handleDownloadAll = useCallback(async () => {
    if (sheets.length === 0) return
    setOfflineBusy(true)
    setOfflineError(null)
    setOfflineResult(null)
    setProgress({ total: sheets.length, done: 0, failed: [], current: null })
    let expected = 0
    try {
      const result = await downloadSheets(sheets, setProgress)
      expected = result.done
      setOfflineResult(result)
      if (result.failed.length > 0) {
        setOfflineError(
          `${result.failed.length} sheet${result.failed.length === 1 ? '' : 's'} failed — retry below.`,
        )
      }
    } catch (error) {
      setOfflineError(error instanceof Error ? error.message : 'Download failed.')
    } finally {
      setOfflineBusy(false)
      // Poll briefly: Cache Storage can lag the service-worker response.
      setCachedCount(await countCachedSheetsSettled(sheets, expected))
    }
  }, [sheets])

  const handleRetryFailed = useCallback(async () => {
    if (!offlineResult || offlineResult.failed.length === 0) return
    const failedIds = new Set(offlineResult.failed.map((failure) => failure.sheetId))
    const retrySheets = sheets.filter((sheet) => failedIds.has(sheet.id))
    if (retrySheets.length === 0) return
    setOfflineBusy(true)
    setOfflineError(null)
    let expected = offlineResult.done
    try {
      const retry = await downloadSheets(retrySheets, (next) => {
        setProgress({
          total: sheets.length,
          done: offlineResult.done + next.done,
          failed: next.failed,
          current: next.current,
        })
      })
      const merged: OfflineResult = {
        total: sheets.length,
        done: offlineResult.done + retry.done,
        failed: retry.failed,
      }
      expected = merged.done
      setOfflineResult(merged)
      if (merged.failed.length > 0) {
        setOfflineError(`${merged.failed.length} sheet(s) still failing.`)
      }
    } catch (error) {
      setOfflineError(error instanceof Error ? error.message : 'Retry failed.')
    } finally {
      setOfflineBusy(false)
      setCachedCount(await countCachedSheetsSettled(sheets, expected))
    }
  }, [offlineResult, sheets])

  const handlePersist = useCallback(async () => {
    setPersisting(true)
    setPersistNote(null)
    const granted = await requestPersistence()
    setPersisting(false)
    if (granted === null) {
      setPersistNote('Persistent storage is not supported in this browser.')
    } else if (granted) {
      setPersistNote('Persistent storage granted — the browser will not evict local data.')
    } else {
      setPersistNote('The browser declined (data can still be evicted under storage pressure).')
    }
    setStorage(await readStorageInfo())
  }, [])

  const handleExport = useCallback(async () => {
    setExporting(true)
    setExportError(null)
    setExportMessage(null)
    const result = await ops.exportBackup({
      unitCode: manifest?.unitCode ?? null,
      unitName: manifest?.unitName ?? null,
      sourceRev: sourceRev ?? null,
    })
    if (!result.ok) {
      setExportError(result.error)
      setExporting(false)
      return
    }
    try {
      const json = JSON.stringify(result.value, null, 2)
      const blob = new Blob([json], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = backupFileName(manifest?.unitCode ?? null)
      document.body.appendChild(link)
      link.click()
      link.remove()
      // Deferred: revoking immediately truncates the download on mobile Chrome.
      const timer = window.setTimeout(() => URL.revokeObjectURL(url), EXPORT_REVOKE_DELAY_MS)
      timersRef.current.push(timer)
      const { data } = result.value
      setExportMessage(
        `Exported ${data.fieldNotes.length} note(s), ${data.photos.length} photo(s), ${data.customTags.length} local tag(s).`,
      )
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'Export failed.')
    }
    setExporting(false)
  }, [manifest, ops, sourceRev])

  const handleImportFile = useCallback(async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setImportError(null)
    setImportMessage(null)
    setImportErrorFromApply(null)
    setPendingImport(null)
    let text: string
    try {
      text = await file.text()
    } catch {
      setImportError('Could not read that file.')
      return
    }
    // Validation + Blob decoding happen here, before any transaction runs.
    const parsed = parseBackup(text)
    if (!parsed.ok) {
      setImportError(parsed.error)
      return
    }
    setPendingImport(parsed.value)
  }, [])

  const handleApplyImport = useCallback(
    async (mode: BackupMode) => {
      if (!pendingImport) return
      setImportBusy(true)
      setImportErrorFromApply(null)
      const result = await ops.importBackup(pendingImport, mode)
      setImportBusy(false)
      if (!result.ok) {
        setImportErrorFromApply(result.error)
        return
      }
      setPendingImport(null)
      setImportMessage(summaryText(result.value))
      setStorage(await readStorageInfo())
    },
    [ops, pendingImport],
  )

  const handleClear = useCallback(async () => {
    setClearing(true)
    setClearMessage(null)
    const result = await ops.clearLocalData()
    setClearing(false)
    setClearStep(0)
    if (!result.ok) {
      setClearMessage(result.error)
      return
    }
    setClearMessage('Local data cleared — theme back to night, nothing stored on this device.')
    setStorage(await readStorageInfo())
  }, [ops])

  const offlineCountText = offlineResult
    ? `${offlineResult.done}/${offlineResult.total} sheets downloaded`
    : progress
      ? `${progress.done}/${progress.total}${progress.current ? ` · downloading ${progress.current}` : ''}`
      : ''
  const cachedText =
    cachedCount === null ? '' : `${cachedCount}/${sheets.length} sheets in the offline cache`

  return (
    <BottomSheet
      open={open}
      title="Settings"
      subtitle="Offline sheets · storage · backup"
      onClose={onClose}
      zIndex={zIndex}
      topLayer={topLayer}
    >
      {ops.statusMessage ? (
        <p className="settings-warning" role="alert">
          {ops.statusMessage}
        </p>
      ) : null}

      <section className="settings-section">
        <h3 className="settings-section__title">
          <CloudDownload size={16} aria-hidden="true" /> Offline sheets
        </h3>
        <p className="settings-section__hint">
          Fetches every drawing listed in manifest.json so the runtime CacheFirst cache
          (drawings-v1) holds them all.
          {cachedText ? ` ${cachedText}.` : ''}
          {swActive === false
            ? ' Service worker inactive (dev server): files are fetched but not cached for offline use.'
            : ''}
        </p>
        <button
          type="button"
          className="action-button action-button--primary settings-action"
          disabled={offlineBusy || sheets.length === 0}
          onClick={() => void handleDownloadAll()}
        >
          <Download size={16} aria-hidden="true" />
          <span>{offlineBusy ? 'Downloading…' : 'Download All Sheets Offline'}</span>
        </button>
        {offlineCountText ? (
          <p className="settings-status" role="status">
            {offlineCountText}
          </p>
        ) : null}
        {offlineError ? (
          <p className="field-note__error" role="alert">
            {offlineError}
          </p>
        ) : null}
        {offlineResult && offlineResult.failed.length > 0 ? (
          <>
            <button
              type="button"
              className="action-button action-button--ghost settings-action"
              disabled={offlineBusy}
              onClick={() => void handleRetryFailed()}
            >
              <RefreshCw size={16} aria-hidden="true" />
              <span>Retry failed ({offlineResult.failed.length})</span>
            </button>
            <ul className="settings-failures">
              {offlineResult.failed.map((failure) => (
                <li key={failure.sheetId}>
                  {failure.sheetId} — {failure.message}
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </section>

      <section className="settings-section">
        <h3 className="settings-section__title">
          <HardDrive size={16} aria-hidden="true" /> Local storage
        </h3>
        <dl className="settings-kv">
          <div className="settings-kv__row">
            <dt>Used</dt>
            <dd>
              {storage ? formatBytes(storage.usage) : '—'}
              {storage?.quota ? ` of ${formatBytes(storage.quota)}` : ''}
            </dd>
          </div>
          <div className="settings-kv__row">
            <dt>Persistent</dt>
            <dd>
              {storage
                ? storage.persisted === null
                  ? 'unknown'
                  : storage.persisted
                    ? 'granted'
                    : 'not granted'
                : '—'}
            </dd>
          </div>
        </dl>
        {storage && !storage.supported ? (
          <p className="settings-section__hint">
            navigator.storage is not available in this browser.
          </p>
        ) : null}
        <button
          type="button"
          className="action-button action-button--ghost settings-action"
          disabled={persisting || !storage?.supported}
          onClick={() => void handlePersist()}
        >
          <Database size={16} aria-hidden="true" />
          <span>{persisting ? 'Requesting…' : 'Request Persistent Storage'}</span>
        </button>
        {persistNote ? (
          <p className="settings-status" role="status">
            {persistNote}
          </p>
        ) : null}
        <p className="settings-section__hint">
          Stored on this device: {ops.notes.length} note(s) · {ops.photoCount} photo(s) ·{' '}
          {ops.customTags.length} local tag(s) · {ops.overrides.length} pin override(s) ·{' '}
          {ops.pinned.length} pinned · {ops.recents.length} recent.
        </p>
      </section>

      <section className="settings-section">
        <h3 className="settings-section__title">
          <Upload size={16} aria-hidden="true" /> Backup &amp; restore
        </h3>
        <p className="settings-section__hint">
          One versioned JSON file carrying all 7 local stores (photos embedded as base64). Keep it
          off-device — clearing Chrome site data would otherwise wipe field notes.
        </p>
        <button
          type="button"
          className="action-button action-button--primary settings-action"
          disabled={exporting}
          onClick={() => void handleExport()}
        >
          <Download size={16} aria-hidden="true" />
          <span>{exporting ? 'Exporting…' : 'Export Backup (JSON)'}</span>
        </button>
        {exportMessage ? (
          <p className="settings-status" role="status">
            {exportMessage}
          </p>
        ) : null}
        {exportError ? (
          <p className="field-note__error" role="alert">
            {exportError}
          </p>
        ) : null}

        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          className="settings-file-input"
          aria-label="Choose a backup file to import"
          onChange={(event) => void handleImportFile(event)}
        />
        <button
          type="button"
          className="action-button action-button--ghost settings-action"
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload size={16} aria-hidden="true" />
          <span>Import Backup…</span>
        </button>
        {importError ? (
          <p className="field-note__error" role="alert">
            {importError}
          </p>
        ) : null}

        {pendingImport ? (
          <div className="settings-import" role="group" aria-label="Confirm backup import">
            <p className="settings-import__text">
              Valid backup
              {pendingImport.meta.exportedAt ? ` from ${pendingImport.meta.exportedAt}` : ''}:{' '}
              {pendingImport.fieldNotes.length} note(s), {pendingImport.photos.length} photo(s),{' '}
              {pendingImport.customTags.length} local tag(s), {pendingImport.pinOverrides.length} pin
              override(s), {pendingImport.pinned.length} pinned, {pendingImport.recents.length}{' '}
              recent.
              {manifest?.unitCode &&
              pendingImport.meta.unitCode &&
              pendingImport.meta.unitCode !== manifest.unitCode ? (
                <strong>
                  {' '}
                  Backup is for {pendingImport.meta.unitCode}, current unit is {manifest.unitCode}.
                </strong>
              ) : null}
            </p>
            <div className="settings-import__actions">
              <button
                type="button"
                className="action-button action-button--ghost"
                disabled={importBusy}
                onClick={() => setPendingImport(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="action-button action-button--primary"
                disabled={importBusy}
                onClick={() => void handleApplyImport('merge')}
              >
                Merge
              </button>
              <button
                type="button"
                className="action-button action-button--danger"
                disabled={importBusy}
                onClick={() => void handleApplyImport('replace')}
              >
                Replace all
              </button>
            </div>
          </div>
        ) : null}
        {importErrorFromApply ? (
          <p className="field-note__error" role="alert">
            {importErrorFromApply}
          </p>
        ) : null}
        {importMessage ? (
          <p className="settings-status" role="status">
            {importMessage}
          </p>
        ) : null}
      </section>

      <section className="settings-section settings-section--danger">
        <h3 className="settings-section__title">
          <Trash2 size={16} aria-hidden="true" /> Danger zone
        </h3>
        {clearStep === 0 ? (
          <button
            type="button"
            className="action-button action-button--danger settings-action"
            onClick={() => setClearStep(1)}
          >
            <Trash2 size={16} aria-hidden="true" />
            <span>Clear Local Data…</span>
          </button>
        ) : (
          <div className="danger-confirm" role="group" aria-label="Confirm clear local data">
            <p className="danger-confirm__text">
              Delete every note, photo, pin override, recent, local tag and setting on this device?
              This cannot be undone without a backup.
            </p>
            <button
              type="button"
              className="action-button action-button--ghost"
              disabled={clearing}
              onClick={() => setClearStep(0)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="action-button action-button--danger"
              disabled={clearing}
              onClick={() => void handleClear()}
            >
              {clearing ? 'Clearing…' : 'Delete everything'}
            </button>
          </div>
        )}
        {clearMessage ? (
          <p className="settings-status" role="status">
            {clearMessage}
          </p>
        ) : null}
      </section>

      <p className="safety-footer">
        Ref: {sourceRev ?? 'unknown'} — Verify in field for live/PTW/LOTO decisions.
      </p>
    </BottomSheet>
  )
}


