import { ChevronRight } from 'lucide-react'
import { useMemo } from 'react'
import { tagSheetEntries } from '../../lib/tags'
import type { Manifest, TagRecord } from '../../types/unitData'
import { BottomSheet } from '../common/BottomSheet'

interface SheetChooserSheetProps {
  open: boolean
  tag: TagRecord
  manifest: Manifest
  activeSheetId: string | null
  onSelect: (sheetId: string) => void
  onClose: () => void
  zIndex: number
  topLayer: boolean
}

/**
 * Multi-sheet jump picker (the `SHEETS (n) →` badge on a search result). Each
 * row switches sheet, centres/zooms the pin and selects it.
 */
export function SheetChooserSheet({
  open,
  tag,
  manifest,
  activeSheetId,
  onSelect,
  onClose,
  zIndex,
  topLayer,
}: SheetChooserSheetProps) {
  const entries = useMemo(() => tagSheetEntries(tag, manifest), [tag, manifest])

  return (
    <BottomSheet
      open={open}
      title={`Sheets for ${tag.tag}`}
      subtitle={`${entries.length} sheet${entries.length === 1 ? '' : 's'} carry this tag`}
      onClose={onClose}
      zIndex={zIndex}
      topLayer={topLayer}
    >
      {entries.length === 0 ? (
        <p className="sheet-empty">{tag.tag} is not pinned on any sheet in manifest.json.</p>
      ) : (
        <ul className="sheet-list">
          {entries.map(({ sheet }) => {
            const current = sheet.id === activeSheetId
            return (
              <li key={sheet.id}>
                <button
                  type="button"
                  className={`sheet-item${current ? ' is-active' : ''}`}
                  onClick={() => onSelect(sheet.id)}
                  aria-label={`Jump to ${sheet.id} ${sheet.title}`}
                >
                  <span className="sheet-item__text">
                    <span className="sheet-item__id">
                      {sheet.id}
                      {current ? ' · current' : ''}
                    </span>
                    <span className="sheet-item__title">{sheet.title}</span>
                  </span>
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </BottomSheet>
  )
}
