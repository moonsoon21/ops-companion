import { ChevronDown, Eye, EyeOff, FileQuestion, Lock, Map } from 'lucide-react'
import { useState } from 'react'
import { sheetPickerLabel } from '../../lib/sheets'
import type { Sheet, SheetType, TagRecord } from '../../types/unitData'
import type { FocusRequest } from '../../types/ui'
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
  onToggleInactive: () => void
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
  onToggleInactive,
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
          <span
            className="pin-mode-badge"
            aria-disabled="true"
            title="Pin / edit mode is locked — moving pins needs IndexedDB persistence (Phase 1C)"
          >
            <Lock size={13} aria-hidden="true" />
            <span>PIN MODE: LOCKED</span>
          </span>
        </div>
      </div>

      <DrawingViewer
        sheet={sheet}
        tags={tags}
        invertSheet={invertSheet}
        selectedTag={selectedTag}
        cardOpen={cardOpen}
        includeInactive={includeInactive}
        focusRequest={focusRequest}
        onReset={() => setInvertSheet(false)}
        onPinClick={onPinClick}
        onBackgroundClick={onBackgroundClick}
        onFocusApplied={onFocusApplied}
      />
    </div>
  )
}
