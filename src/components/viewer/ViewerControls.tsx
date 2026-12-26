import { Maximize, Minus, Plus, RotateCcw } from 'lucide-react'

interface ViewerControlsProps {
  onZoomIn: () => void
  onZoomOut: () => void
  onFit: () => void
  onReset: () => void
}

/** Thumb-zone zoom / fit / reset cluster (44×44 targets, bottom-right). */
export function ViewerControls({ onZoomIn, onZoomOut, onFit, onReset }: ViewerControlsProps) {
  return (
    <div className="viewer__controls">
      <button type="button" className="viewer-control" onClick={onZoomIn} aria-label="Zoom in">
        <Plus size={20} aria-hidden="true" />
      </button>
      <button type="button" className="viewer-control" onClick={onZoomOut} aria-label="Zoom out">
        <Minus size={20} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="viewer-control"
        onClick={onFit}
        aria-label="Fit sheet to screen"
      >
        <Maximize size={20} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="viewer-control"
        onClick={onReset}
        aria-label="Reset view and sheet options"
        title="Reset view — fit sheet and turn Invert Sheet off"
      >
        <RotateCcw size={20} aria-hidden="true" />
      </button>
    </div>
  )
}
