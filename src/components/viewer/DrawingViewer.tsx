import L from 'leaflet'
import { TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { unitDataUrl } from '../../data/unitDataUrl'
import { normToLatLng, sheetBounds } from '../../lib/coords'
import { activePinsForSheet } from '../../lib/pins'
import type { Sheet, TagRecord } from '../../types/unitData'
import { tagPinIcon } from './pinIcon'
import { ViewerControls } from './ViewerControls'

interface DrawingViewerProps {
  sheet: Sheet
  tags: TagRecord[]
  invertSheet: boolean
  /** Reset also restores the sheet options (Invert Sheet off). */
  onReset?: () => void
}

type ImageStatus = 'loading' | 'ready' | 'error'

export function DrawingViewer({ sheet, tags, invertSheet, onReset }: DrawingViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const overlayRef = useRef<L.ImageOverlay | null>(null)
  const pinsRef = useRef<L.LayerGroup | null>(null)
  const invertRef = useRef(invertSheet)
  const fitZoomRef = useRef<number | null>(null)
  const [imageEvent, setImageEvent] = useState<{
    sheetId: string
    status: 'ready' | 'error'
  } | null>(null)

  // Derived, so a sheet change is 'loading' on the very first render — stale
  // error/ready states from the previous sheet can never leak through.
  const imageStatus: ImageStatus =
    imageEvent && imageEvent.sheetId === sheet.id ? imageEvent.status : 'loading'

  // Latest invert flag for the overlay-swap effect, without re-fitting the map
  // every time the toggle flips.
  useEffect(() => {
    invertRef.current = invertSheet
  }, [invertSheet])

  const bounds = useMemo(() => sheetBounds(sheet), [sheet])

  // Tag labels only render once zoomed in enough for them to stay legible;
  // at full-sheet fit clustered pins would stack their pills on top of each
  // other, so they collapse to plain dots until zoom >= fit + 1.5 steps.
  const syncPinLabels = useCallback(() => {
    const map = mapRef.current
    if (!map) return
    const fitZoom = fitZoomRef.current
    const showLabels = fitZoom !== null && map.getZoom() >= fitZoom + 1.5
    map.getContainer().dataset.pinLabels = showLabels ? 'on' : 'off'
  }, [])

  // 1) Map lifecycle — created once per mount, fully disposed on unmount.
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const map = L.map(container, {
      crs: L.CRS.Simple,
      zoomControl: false,
      attributionControl: false,
      minZoom: -6,
      maxZoom: 2,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
    })
    mapRef.current = map
    pinsRef.current = L.layerGroup().addTo(map)
    map.on('zoomend', syncPinLabels)

    const observer = new ResizeObserver(() => map.invalidateSize())
    observer.observe(container)

    return () => {
      observer.disconnect()
      map.off('zoomend', syncPinLabels)
      overlayRef.current = null
      pinsRef.current = null
      mapRef.current = null
      fitZoomRef.current = null
      map.remove()
    }
  }, [syncPinLabels])

  // 2) Exactly one active image overlay: remove the previous sheet's image
  //    before adding the next one, then fit the new bounds.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const imageBounds = L.latLngBounds(bounds)
    const overlay = L.imageOverlay(unitDataUrl(sheet.file), imageBounds)

    const handleLoad = () => {
      if (overlayRef.current !== overlay) return
      setImageEvent({ sheetId: sheet.id, status: 'ready' })
    }
    const handleError = () => {
      if (overlayRef.current !== overlay) return
      setImageEvent({ sheetId: sheet.id, status: 'error' })
    }
    overlay.on('load', handleLoad)
    overlay.on('error', handleError)

    overlayRef.current = overlay
    overlay.addTo(map)
    overlay.getElement()?.classList.toggle('sheet-image--inverted', invertRef.current)

    map.setMaxBounds(imageBounds.pad(0.15))
    map.fitBounds(imageBounds, { padding: [8, 8], animate: false })
    const fitZoom = map.getZoom()
    fitZoomRef.current = fitZoom
    map.setMinZoom(fitZoom - 1.5)
    map.setMaxZoom(Math.max(fitZoom + 3.5, 0.5))
    syncPinLabels()

    return () => {
      overlay.off('load', handleLoad)
      overlay.off('error', handleError)
      if (overlayRef.current === overlay) overlayRef.current = null
      overlay.remove()
    }
  }, [sheet, bounds, syncPinLabels])

  // 3) Read-only tag pins for the active sheet (active status only by default).
  useEffect(() => {
    const pins = pinsRef.current
    if (!pins) return

    pins.clearLayers()
    for (const pin of activePinsForSheet(tags, sheet.id)) {
      const { lat, lng } = normToLatLng(pin.x, pin.y, sheet)
      L.marker(L.latLng(lat, lng), {
        icon: tagPinIcon(pin.tag),
        interactive: false,
        keyboard: false,
      }).addTo(pins)
    }
  }, [sheet, tags])

  // 4) Invert Sheet is scoped to the drawing <img> alone — pins, labels and
  //    controls live in other panes and are never filtered.
  useEffect(() => {
    const element = overlayRef.current?.getElement()
    if (element) element.classList.toggle('sheet-image--inverted', invertSheet)
  }, [invertSheet, sheet])

  // Zoom steps are applied without Leaflet's zoom transition: rapid thumb taps
  // would otherwise be dropped by `_tryAnimatedZoom` while a zoom is in flight.
  const zoomBy = useCallback((delta: number) => {
    const map = mapRef.current
    if (!map) return
    map.stop()
    map.setZoom(map.getZoom() + delta, { animate: false })
  }, [])

  const zoomIn = useCallback(() => zoomBy(0.5), [zoomBy])

  const zoomOut = useCallback(() => zoomBy(-0.5), [zoomBy])

  const fit = useCallback(() => {
    const map = mapRef.current
    if (!map) return
    map.stop()
    map.fitBounds(L.latLngBounds(bounds), { padding: [8, 8], animate: false })
  }, [bounds])

  const reset = useCallback(() => {
    const map = mapRef.current
    if (!map) return
    map.stop()
    map.fitBounds(L.latLngBounds(bounds), { padding: [8, 8], animate: false })
    onReset?.()
  }, [bounds, onReset])

  return (
    <div className="viewer">
      <div ref={containerRef} className="viewer__map" />

      {imageStatus === 'loading' ? (
        <p className="viewer__status" role="status">
          Loading {sheet.id}…
        </p>
      ) : null}

      {imageStatus === 'error' ? (
        <p className="viewer__status viewer__status--error" role="alert">
          <TriangleAlert size={16} aria-hidden="true" />
          <span>Could not load {sheet.file}. Check unit-data/drawings/.</span>
        </p>
      ) : null}

      <ViewerControls onZoomIn={zoomIn} onZoomOut={zoomOut} onFit={fit} onReset={reset} />
    </div>
  )
}
