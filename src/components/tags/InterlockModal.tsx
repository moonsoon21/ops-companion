import { ArrowUpRight } from 'lucide-react'
import type { Interlock, Manifest } from '../../types/unitData'
import { BottomSheet } from '../common/BottomSheet'

interface InterlockModalProps {
  open: boolean
  id: string
  interlock: Interlock | null
  manifest: Manifest | null
  onOpenSheet: (sheetId: string) => void
  onClose: () => void
  zIndex: number
  topLayer: boolean
}

/**
 * Interlock Detail modal resolved from `interlocks.json`:
 * Trigger → Voting → Actions, plus a jump to the source sheet. A linked ID
 * that is missing from the JSON is reported plainly, never guessed.
 */
export function InterlockModal({
  open,
  id,
  interlock,
  manifest,
  onOpenSheet,
  onClose,
  zIndex,
  topLayer,
}: InterlockModalProps) {
  const sourceSheetTitle = interlock
    ? (manifest?.sheets.find((sheet) => sheet.id === interlock.sourceSheet)?.title ?? null)
    : null

  return (
    <BottomSheet
      open={open}
      title={`Interlock ${interlock?.id ?? id}`}
      subtitle={interlock ? `Voting ${interlock.voting}` : undefined}
      onClose={onClose}
      zIndex={zIndex}
      topLayer={topLayer}
      variant="modal"
    >
      {!interlock ? (
        <p className="sheet-empty">
          {id} is referenced by a tag but is not present in interlocks.json.
        </p>
      ) : (
        <div className="interlock-detail">
          <section className="interlock-detail__block">
            <h3 className="interlock-detail__title">Trigger</h3>
            <p>{interlock.trigger || '—'}</p>
          </section>

          <section className="interlock-detail__block">
            <h3 className="interlock-detail__title">Voting</h3>
            <p>
              <span className="interlock-detail__voting">{interlock.voting || '—'}</span>
            </p>
          </section>

          <section className="interlock-detail__block">
            <h3 className="interlock-detail__title">Actions</h3>
            {(interlock.actions ?? []).length > 0 ? (
              <ul className="interlock-detail__actions">
                {(interlock.actions ?? []).map((action) => (
                  <li key={action}>• {action}</li>
                ))}
              </ul>
            ) : (
              <p className="details-muted">No actions listed in interlocks.json.</p>
            )}
          </section>

          <section className="interlock-detail__block">
            <h3 className="interlock-detail__title">Source sheet</h3>
            <p className="interlock-detail__sheet">
              <span>{interlock.sourceSheet}</span>
              {sourceSheetTitle ? (
                <span className="interlock-detail__sheet-title">{sourceSheetTitle}</span>
              ) : null}
            </p>
            <button
              type="button"
              className="action-button action-button--ghost"
              onClick={() => onOpenSheet(interlock.sourceSheet)}
            >
              <span>OPEN SHEET</span>
              <ArrowUpRight size={16} aria-hidden="true" />
            </button>
          </section>
        </div>
      )}
    </BottomSheet>
  )
}
