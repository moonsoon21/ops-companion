import { BottomSheet } from '../common/BottomSheet'

interface SettingsStubSheetProps {
  open: boolean
  sourceRev: string | null
  onClose: () => void
  zIndex?: number
  topLayer?: boolean
}

/** Settings stub — backup + offline sheet download land in Phase 1C. */
export function SettingsStubSheet({
  open,
  sourceRev,
  onClose,
  zIndex,
  topLayer,
}: SettingsStubSheetProps) {
  return (
    <BottomSheet
      open={open}
      title="Settings"
      subtitle="Phase 1C will add the backup and offline-sheet controls"
      onClose={onClose}
      zIndex={zIndex}
      topLayer={topLayer}
    >
      <ul className="stub-list">
        <li>Backup export / import (JSON + ZIP) — Phase 1C</li>
        <li>Download all sheets offline — Phase 1C</li>
        <li>Field notes &amp; photos storage — Phase 1C</li>
      </ul>
      <p className="safety-footer">
        Ref: {sourceRev ?? 'unknown'} — Verify in field for live/PTW/LOTO decisions.
      </p>
    </BottomSheet>
  )
}
