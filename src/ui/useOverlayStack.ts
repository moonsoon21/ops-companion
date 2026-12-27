import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

/**
 * One layer per overlay. Push order is close order (LIFO) and mirrors the
 * Android Back button:
 *   search → card → details → interlock / sheetChooser / legend / picker / settings
 */
export type Layer =
  | { kind: 'search' }
  | { kind: 'card'; tag: string }
  | { kind: 'details'; tag: string }
  | { kind: 'interlock'; id: string }
  | { kind: 'sheetChooser'; tag: string }
  | { kind: 'legend' }
  | { kind: 'picker' }
  | { kind: 'settings' }

export interface OverlayStack {
  layers: Layer[]
  top: Layer | null
  push: (layer: Layer) => void
  closeTop: () => void
  dismissAll: (then?: () => void) => void
}

function layerKey(layer: Layer): string {
  switch (layer.kind) {
    case 'card':
      return `card:${layer.tag}`
    case 'details':
      return `details:${layer.tag}`
    case 'interlock':
      return `interlock:${layer.id}`
    case 'sheetChooser':
      return `sheetChooser:${layer.tag}`
    default:
      return layer.kind
  }
}

/** `history.state.opsDepth` → stack depth (0 for the initial entry / foreign state). */
function depthFromState(state: unknown): number {
  if (typeof state === 'object' && state !== null) {
    const depth = (state as { opsDepth?: unknown }).opsDepth
    if (typeof depth === 'number' && Number.isInteger(depth) && depth >= 0) return depth
  }
  return 0
}

/**
 * Overlay stack kept in sync with browser history.
 *
 * The stack is only ever *popped* inside `popstate`, where the depth comes from
 * `event.state.opsDepth`; every close (X, backdrop, Esc, Android Back) routes
 * through `history.back()`. That makes a desync — and the classic "press Back
 * twice / exit the app" bug — impossible.
 */
export function useOverlayStack(): OverlayStack {
  const [layers, setLayers] = useState<Layer[]>([])
  const layersRef = useRef<Layer[]>([])
  const pendingThenRef = useRef<(() => void) | null>(null)

  const apply = useCallback((next: Layer[]) => {
    layersRef.current = next
    setLayers(next)
  }, [])

  useEffect(() => {
    const current =
      typeof window.history.state === 'object' && window.history.state !== null
        ? (window.history.state as Record<string, unknown>)
        : {}
    window.history.replaceState({ ...current, opsDepth: 0 }, '')

    const onPopState = (event: PopStateEvent) => {
      const depth = depthFromState(event.state)
      apply(layersRef.current.slice(0, depth))
      const then = pendingThenRef.current
      pendingThenRef.current = null
      then?.()
    }

    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [apply])

  const push = useCallback(
    (layer: Layer) => {
      const current = layersRef.current
      const top = current[current.length - 1]
      // Already on top (e.g. tapping the search bar again): never stack a duplicate.
      if (top && layerKey(top) === layerKey(layer)) return
      // Pin → pin: swap the card in place, keeping the same history depth.
      if (top && top.kind === 'card' && layer.kind === 'card') {
        apply([...current.slice(0, -1), layer])
        return
      }
      const next = [...current, layer]
      apply(next)
      window.history.pushState({ opsDepth: next.length }, '')
    },
    [apply],
  )

  const closeTop = useCallback(() => {
    if (layersRef.current.length === 0) return
    window.history.back()
  }, [])

  const dismissAll = useCallback((then?: () => void) => {
    const depth = layersRef.current.length
    // `history.go(0)` reloads the page — never call it.
    if (depth === 0) {
      then?.()
      return
    }
    pendingThenRef.current = then ?? null
    window.history.go(-depth)
  }, [])

  return useMemo<OverlayStack>(
    () => ({
      layers,
      top: layers.length > 0 ? layers[layers.length - 1] : null,
      push,
      closeTop,
      dismissAll,
    }),
    [layers, push, closeTop, dismissAll],
  )
}
