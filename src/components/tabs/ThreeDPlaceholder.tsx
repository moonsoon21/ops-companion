import { Box } from 'lucide-react'
import type { Manifest } from '../../types/unitData'
import { EmptyState } from '../common/EmptyState'

interface ThreeDPlaceholderProps {
  model3d: Manifest['model3d']
}

/**
 * Phase 1 graceful placeholder. `models/unit-dummy.glb` is not bundled yet, so
 * this tab must never attempt to load it — it just states the expected model.
 */
export function ThreeDPlaceholder({ model3d }: ThreeDPlaceholderProps) {
  const meta = model3d
    ? [`expected: unit-data/${model3d.file}`, `manifest status: ${model3d.status}`, 'bundled: no']
    : ['manifest.json has no model3d entry']

  return (
    <div className="tab-scroll">
      <EmptyState
        icon={Box}
        title="3D blockout arrives in Phase 2"
        body="This tab will show the low-poly unit blockout (Y-up, 1 unit = 1 m) with deck filtering, named-mesh highlighting and LOCATE IN 3D. No 3D model is loaded in Phase 1A."
        meta={meta}
      />
    </div>
  )
}
