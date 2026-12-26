import { ChevronDown, FileQuestion, Lock, Map } from 'lucide-react'
import { useState } from 'react'
import { sheetPickerLabel } from '../../lib/sheets'
import type { Sheet, SheetType, TagRecord } from '../../types/unitData'
import { EmptyState } from '../common/EmptyState'
import { DrawingViewer } from './DrawingViewer'
import { InvertToggle } from './InvertToggle'

interface DrawingTabProps {
  type: SheetType
  sheet: Sheet | null
  tags: TagRecord[]
  onOpenPicker: () => void
}

export function DrawingTab({ type, sheet, tags, onOpenPicker }: DrawingTabProps) {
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
          <span
            className="pin-mode-badge"
            aria-disabled="true"
            title="Pin / edit mode is locked — editing arrives in Phase 1B"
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
        onReset={() => setInvertSheet(false)}
      />
    </div>
  )
}
