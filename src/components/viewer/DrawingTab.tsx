import { ChevronDown, Eye, EyeOff, FileQuestion, Lock, LockOpen, Map, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { overrideKey } from '../../lib/effectiveTags'
import { sheetPickerLabel } from '../../lib/sheets'
import type { Sheet, SheetType, TagRecord } from '../../types/unitData'
import type { FocusRequest, PinMoveUndo } from '../../types/ui'
import { EmptyState } from '../common/EmptyState'
import { DrawingViewer } from './DrawingViewer'
import { InvertToggle } from './InvertToggle'

interface DrawingTabProps {
  type: SheetType
  sheet: Sheet | null
  tags: TagRecord[]
  selectedTag: string | null
  cardOpen: boolean
  includeInactive: boolean
  focusRequest: FocusRequest | null
  /** Pin / Edit mode — always locked on load and on every tab/sheet change. */
  pinModeUnlocked: boolean
  /** Pin armed for a tap-to-reposition move. */
  armedTag: string | null
  /** Single-level undo slot for the last field pin move. */
  lastMove: PinMoveUndo | null
  localTagIds: ReadonlySet<string>
  overriddenKeys: ReadonlySet<string>
  onToggleInactive: () => void
  onTogglePinMode: () => void
  onUndoMove: () => void
  onResetPin: (tag: string, sheetId: string) => void
  onArmPin: (tag: string) => void
  onDisarmPin: () => void
  onMovePin: (tag: string, sheetId: string, x: number, y: number) => void
  onPlaceCustomTag: (sheetId: string, x: number, y: number) => void
  onOpenPicker: () => void
  onPinClick: (tag: string) => void
  onBackgroundClick: () => void
  onFocusApplied: (nonce: number) => void
}

export function DrawingTab({
  type,
  sheet,
  tags,
  selectedTag,
  cardOpen,
  includeInactive,
  focusRequest,
  pinModeUnlocked,
  armedTag,
  lastMove,
  localTagIds,
  overriddenKeys,
  onToggleInactive,
  onTogglePinMode,
  onUndoMove,
  onResetPin,
  onArmPin,
  onDisarmPin,
  onMovePin,
  onPlaceCustomTag,
  onOpenPicker,
  onPinClick,
  onBackgroundClick,
  onFocusApplied,
}: DrawingTabProps) {
  const [invertSheet, setInvertSheet] = useState(false)

  if (!sheet) {
    return (
      <div className="tab-scroll">
        <EmptyState
          icon={type === 'plot' ? Map : FileQuestion}
          title={type === 'plot' ? 'No plot plan in this unit data' : 'No P&ID sheets in this unit data'}
          body="manifest.json lists no sheet of this type. Add one under unit-data/drawings/ and reload."
          meta={['checked: unit-data/manifest.json → sheets[].type']}
        />
      </div>
    )
  }

  const resetTarget = armedTag ?? (lastMove && lastMove.sheetId === sheet.id ? lastMove.tag : null)
  const canReset = resetTarget !== null && overriddenKeys.has(overrideKey(resetTarget, sheet.id))

  return (
    <div className="drawing-tab">
      <div className="drawing-tab__toolbar">
        <button
          type="button"
          className="sheet-picker-button"
          onClick={onOpenPicker}
          aria-haspopup="dialog"
          aria-label={`Change sheet — current sheet ${sheetPickerLabel(sheet)}`}
        >
          <span className="sheet-picker-button__label">{sheetPickerLabel(sheet)}</span>
          <ChevronDown size={18} aria-hidden="true" />
        </button>

        <div className="drawing-tab__row">
          <InvertToggle active={invertSheet} onToggle={() => setInvertSheet((value) => !value)} />
          <button
            type="button"
            className={`chip-icon-toggle${includeInactive ? ' is-active' : ''}`}
            aria-pressed={includeInactive}
            aria-label="Show inactive and dismantled pins"
            title="Show inactive / dismantled pins"
            onClick={onToggleInactive}
          >
            {includeInactive ? (
              <Eye size={18} aria-hidden="true" />
            ) : (
              <EyeOff size={18} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className={`pin-mode-toggle${pinModeUnlocked ? ' is-unlocked' : ''}`}
            aria-pressed={pinModeUnlocked}
            aria-label={pinModeUnlocked ? 'Lock pin edit mode' : 'Unlock pin edit mode'}
            title={
              pinModeUnlocked
                ? 'Lock Pin Edit mode'
                : 'Unlock Pin Edit mode to move pins or add a local tag'
            }
            onClick={onTogglePinMode}
          >
            {pinModeUnlocked ? (
              <LockOpen size={14} aria-hidden="true" />
            ) : (
              <Lock size={14} aria-hidden="true" />
            )}
            <span>{pinModeUnlocked ? 'PIN MODE: UNLOCKED' : 'PIN MODE: LOCKED'}</span>
          </button>
        </div>

        {pinModeUnlocked ? (
          <div className="pin-mode-banner" role="status">
            <p className="pin-mode-banner__text">
              <TriangleAlert size={15} aria-hidden="true" />
              <span>
                {armedTag
                  ? `Tap the new position for ${armedTag} — or tap ${armedTag} again to cancel.`
                  : 'PIN EDIT ON — tap a pin to move it, or tap an empty spot to add a local tag.'}
              </span>
            </p>
            <div className="pin-mode-banner__actions">
              {armedTag ? (
                <button type="button" className="pin-mode-action" onClick={onDisarmPin}>
                  Cancel move
                </button>
              ) : null}
              {lastMove ? (
                <button type="button" className="pin-mode-action" onClick={onUndoMove}>
                  Undo last move
                </button>
              ) : null}
              {canReset && resetTarget ? (
                <button
                  type="button"
                  className="pin-mode-action"
                  onClick={() => onResetPin(resetTarget, sheet.id)}
                >
                  Reset {resetTarget} to default
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      <DrawingViewer
        sheet={sheet}
        tags={tags}
        invertSheet={invertSheet}
        selectedTag={selectedTag}
        cardOpen={cardOpen}
        includeInactive={includeInactive}
        focusRequest={focusRequest}
        pinModeUnlocked={pinModeUnlocked}
        armedTag={armedTag}
        localTagIds={localTagIds}
        overriddenKeys={overriddenKeys}
        onReset={() => setInvertSheet(false)}
        onPinClick={onPinClick}
        onBackgroundClick={onBackgroundClick}
        onArmPin={onArmPin}
        onDisarmPin={onDisarmPin}
        onMovePin={onMovePin}
        onPlaceCustomTag={onPlaceCustomTag}
        onFocusApplied={onFocusApplied}
      />
    </div>
  )
}
