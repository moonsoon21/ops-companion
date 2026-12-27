import L from 'leaflet'
import { TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { unitDataUrl } from '../../data/unitDataUrl'
import { latLngToNorm, normToLatLng, sheetBounds } from '../../lib/coords'
import { overrideKey } from '../../lib/effectiveTags'
import { pinsForSheet } from '../../lib/pins'
import type { Sheet, TagRecord } from '../../types/unitData'
import type { FocusRequest } from '../../types/ui'
import { tagPinIcon } from './pinIcon'
import { ViewerControls } from './ViewerControls'

/** 44px tap target around a pin centre (matches the `--tap` token). */
const PIN_HIT_RADIUS = 22
const NO_IDS: ReadonlySet<string> = new Set()

interface DrawingViewerProps {
  sheet: Sheet
  tags: TagRecord[]
  invertSheet: boolean
  /** Pin highlighted as the current selection. */
  selectedTag?: string | null
  /** True while the compact card is docked over the bottom of the viewer. */
  cardOpen?: boolean
  /** Viewer-level toggle — inactive / dismantled pins stay hidden by default. */
  includeInactive?: boolean
  /** One-shot sheet/pin focus (used by search jumps, sheet jumps, off-page links). */
  focusRequest?: FocusRequest | null
  /** Pin / Edit mode is unlocked: tap a pin, then tap its new position. */
  pinModeUnlocked?: boolean
  /** Pin currently armed for a tap-to-reposition move. */
  armedTag?: string | null
  /** Local-only tag ids (customTags) — distinct LOCAL pin style. */
  localTagIds?: ReadonlySet<string>
  /** `${tag}|${sheetId}` keys whose pin sits at a field-overridden position. */
  overriddenKeys?: ReadonlySet<string>
  /** Reset also restores the sheet options (Invert Sheet off). */
  onReset?: () => void
  onPinClick?: (tag: string) => void
  onBackgroundClick?: () => void
  onArmPin?: (tag: string) => void
  onDisarmPin?: () => void
  onMovePin?: (tag: string, sheetId: string, x: number, y: number) => void
  onPlaceCustomTag?: (sheetId: string, x: number, y: number) => void
  /** Reports the applied nonce so the shell can clear the request (no re-jump on remount). */
  onFocusApplied?: (nonce: number) => void
}

type ImageStatus = 'loading' | 'ready' | 'error'

interface PinHit {
  tag: string
  lat: number
  lng: number
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

export function DrawingViewer({
  sheet,
  tags,
  invertSheet,
  selectedTag = null,
  cardOpen = false,
  includeInactive = false,
  focusRequest = null,
  pinModeUnlocked = false,
  armedTag = null,
  localTagIds = NO_IDS,
  overriddenKeys = NO_IDS,
  onReset,
  onPinClick,
  onBackgroundClick,
  onArmPin,
  onDisarmPin,
  onMovePin,
  onPlaceCustomTag,
  onFocusApplied,
}: DrawingViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const overlayRef = useRef<L.ImageOverlay | null>(null)
  const pinsRef = useRef<L.LayerGroup | null>(null)
  const invertRef = useRef(invertSheet)
  const fitZoomRef = useRef<number | null>(null)
  const pinHitsRef = useRef<PinHit[]>([])
  const appliedFocusRef = useRef<number | null>(null)
  const sheetRef = useRef(sheet)
  const unlockedRef = useRef(pinModeUnlocked)
  const armedRef = useRef(armedTag)
  const onPinClickRef = useRef(onPinClick)
  const onBackgroundClickRef = useRef(onBackgroundClick)
  const onArmPinRef = useRef(onArmPin)
  const onDisarmPinRef = useRef(onDisarmPin)
  const onMovePinRef = useRef(onMovePin)
  const onPlaceCustomTagRef = useRef(onPlaceCustomTag)
  const onFocusAppliedRef = useRef(onFocusApplied)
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

  // Callbacks live in refs so the once-per-mount map listener never goes stale.
  useEffect(() => {
    onPinClickRef.current = onPinClick
  }, [onPinClick])

  useEffect(() => {
    onBackgroundClickRef.current = onBackgroundClick
  }, [onBackgroundClick])

  useEffect(() => {
    onArmPinRef.current = onArmPin
  }, [onArmPin])

  useEffect(() => {
    onDisarmPinRef.current = onDisarmPin
  }, [onDisarmPin])

  useEffect(() => {
    onMovePinRef.current = onMovePin
  }, [onMovePin])

  useEffect(() => {
    onPlaceCustomTagRef.current = onPlaceCustomTag
  }, [onPlaceCustomTag])

  useEffect(() => {
    onFocusAppliedRef.current = onFocusApplied
  }, [onFocusApplied])

  useEffect(() => {
    sheetRef.current = sheet
  }, [sheet])

  useEffect(() => {
    unlockedRef.current = pinModeUnlocked
  }, [pinModeUnlocked])

  useEffect(() => {
    armedRef.current = armedTag
  }, [armedTag])

  // Pins are plain `divIcon` markers (no DOM hit boxes) and taps are resolved
  // here by nearest centre within a 44px radius — PT-104 and PI-104 overlap at
  // full-sheet fit, so DOM hit boxes would let the top marker swallow the tap.
  //
  // Locked: tap a pin → card, tap empty → background (closes the card).
  // Unlocked (Pin Edit): tap a pin → arm it; tap the armed pin again → disarm;
  // tap anywhere else → move the armed pin there; tap empty with nothing armed
  // → open the New Custom Tag sheet at that spot.
  const handleMapClick = useCallback((event: L.LeafletMouseEvent) => {
    const map = mapRef.current
    if (!map) return
    const point = event.containerPoint
    let hit: { tag: string; dist: number } | null = null
    for (const pin of pinHitsRef.current) {
      const pinPoint = map.latLngToContainerPoint(L.latLng(pin.lat, pin.lng))
      const dist = Math.hypot(pinPoint.x - point.x, pinPoint.y - point.y)
      if (dist <= PIN_HIT_RADIUS && (!hit || dist < hit.dist)) hit = { tag: pin.tag, dist }
    }

    if (unlockedRef.current) {
      const armed = armedRef.current
      if (armed) {
        if (hit && hit.tag === armed) {
          onDisarmPinRef.current?.()
          return
        }
        const { x, y } = latLngToNorm(event.latlng.lat, event.latlng.lng, sheetRef.current)
        onMovePinRef.current?.(armed, sheetRef.current.id, clamp01(x), clamp01(y))
        return
      }
      if (hit) {
        onArmPinRef.current?.(hit.tag)
        return
      }
      const { x, y } = latLngToNorm(event.latlng.lat, event.latlng.lng, sheetRef.current)
      onPlaceCustomTagRef.current?.(sheetRef.current.id, clamp01(x), clamp01(y))
      return
    }

    if (hit) onPinClickRef.current?.(hit.tag)
    else onBackgroundClickRef.current?.()
  }, [])

  const bounds = useMemo(() => sheetBounds(sheet), [sheet])

  // Tag labels only render once zoomed in enough for them to stay legible;
  // at full-sheet fit clustered pins would stack their pills on top of each
  // other, so they collapse to plain dots until zoom >= fit + 1.5 steps.
  const syncPinLabels = useCallback(() => {
    const map = mapRef.current
    if (!map) return
    const fitZoom = fitZoomRef.current
    const unlocked = unlockedRef.current
    // Pin Edit mode keeps every label visible so the armed pin is unambiguous.
    const showLabels = (fitZoom !== null && map.getZoom() >= fitZoom + 1.5) || unlocked
    const container = map.getContainer()
    container.dataset.pinLabels = showLabels ? 'on' : 'off'
    container.dataset.pinMode = unlocked ? 'unlocked' : 'locked'
  }, [])

  useEffect(() => {
    syncPinLabels()
  }, [pinModeUnlocked, syncPinLabels])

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
    map.on('click', handleMapClick)

    const observer = new ResizeObserver(() => map.invalidateSize())
    observer.observe(container)

    return () => {
      observer.disconnect()
      map.off('zoomend', syncPinLabels)
      map.off('click', handleMapClick)
      overlayRef.current = null
      pinsRef.current = null
      mapRef.current = null
      fitZoomRef.current = null
      pinHitsRef.current = []
      map.remove()
    }
  }, [syncPinLabels, handleMapClick])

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

  // 3) Tag pins for the active sheet — active only unless the viewer's
  //    "show inactive" toggle is on. Rebuilt when the selection changes so the
  //    selected pin can be highlighted (and its label kept visible at fit).
  //    Local (customTags) pins get a square cyan dot + LOCAL badge; pins that
  //    sit on a field override get a corner flag; the armed pin is ringed.
  useEffect(() => {
    const pins = pinsRef.current
    if (!pins) return

    pins.clearLayers()
    const hits: PinHit[] = []
    for (const pin of pinsForSheet(tags, sheet.id, { includeInactive })) {
      const { lat, lng } = normToLatLng(pin.x, pin.y, sheet)
      L.marker(L.latLng(lat, lng), {
        icon: tagPinIcon({
          label: pin.tag,
          selected: pin.tag === selectedTag,
          inactive: pin.status !== 'active',
          local: localTagIds.has(pin.tag),
          moved: overriddenKeys.has(overrideKey(pin.tag, sheet.id)),
          armed: pinModeUnlocked && pin.tag === armedTag,
        }),
        interactive: false,
        keyboard: false,
      }).addTo(pins)
      hits.push({ tag: pin.tag, lat, lng })
    }
    pinHitsRef.current = hits
  }, [
    sheet,
    tags,
    includeInactive,
    selectedTag,
    pinModeUnlocked,
    armedTag,
    localTagIds,
    overriddenKeys,
  ])

  // 3b) One-shot focus (search jump, sheet jump, off-page link): centre the pin
  //     and zoom to at least `fitZoom + 1.5`, the label-reveal threshold, so
  //     the selected pin is readable straight away.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !focusRequest) return
    if (focusRequest.sheetId !== sheet.id) return
    if (appliedFocusRef.current === focusRequest.nonce) return
    appliedFocusRef.current = focusRequest.nonce

    const fitZoom = fitZoomRef.current ?? map.getZoom()
    const { lat, lng } = normToLatLng(focusRequest.x, focusRequest.y, sheet)
    const threshold = Math.ceil((fitZoom + 1.5) / 0.25) * 0.25
    const target = Math.min(map.getMaxZoom(), Math.max(map.getZoom(), threshold))
    map.stop()
    map.setView(L.latLng(lat, lng), target, { animate: false })
    syncPinLabels()
    onFocusAppliedRef.current?.(focusRequest.nonce)
  }, [focusRequest, sheet, syncPinLabels])

  // 3c) The compact card docks over the bottom of the viewer, and the map
  //     centre can sit below its top edge. Pan just enough (never animated) so
  //     the selected pin stays visible above the card.
  useEffect(() => {
    const map = mapRef.current
    const container = containerRef.current
    if (!map || !container || !cardOpen || !selectedTag) return
    const hit = pinHitsRef.current.find((pin) => pin.tag === selectedTag)
    if (!hit) return
    const main = container.closest('.app-main')
    const card = main?.querySelector<HTMLElement>('.tag-card')
    if (!main || !card) return
    // Layout geometry, not `getBoundingClientRect()`: the card slides in with a
    // 24px translate, which would misreport its resting top edge.
    const containerRect = container.getBoundingClientRect()
    const inset = Math.max(0, containerRect.bottom - (main.getBoundingClientRect().bottom - card.offsetHeight))
    if (inset <= 0) return
    const point = map.latLngToContainerPoint(L.latLng(hit.lat, hit.lng))
    const limit = containerRect.height - inset - 28
    const delta = point.y - limit
    if (delta <= 0) return
    map.stop()
    map.panBy([0, -delta], { animate: false })
  }, [cardOpen, selectedTag, sheet, focusRequest])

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
