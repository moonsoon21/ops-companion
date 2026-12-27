import { Maximize2, X } from 'lucide-react'
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
} from 'react'
import type { PhotoRow } from '../../db/opsDb'
import { getPhoto, updatePhotoCaption } from '../../db/opsRepo'

interface PhotoLightboxProps {
  open: boolean
  tag: string
  photoId: string
  zIndex: number
  onClose: () => void
}

const MAX_SCALE = 4
/** Clicks this soon after a pan/pinch never close the lightbox. */
const GESTURE_GRACE_MS = 400

interface Gesture {
  start: { x: number; y: number }
  origin: { x: number; y: number }
  moved: boolean
  pinchDist: number | null
}

function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/**
 * Full-screen photo lightbox — always the TOPMOST layer of the opsDepth stack,
 * so Android Back closes it before the Tag Details screen underneath.
 *
 * Renders the full-resolution stored blob (never the thumbnail) through its own
 * object URL, revoked on unmount / photo change. Pinch-zoom + drag-pan use
 * pointer events only (no gesture library, no external camera/zoom package).
 */
export function PhotoLightbox({ open, tag, photoId, zIndex, onClose }: PhotoLightboxProps) {
  const [photo, setPhoto] = useState<PhotoRow | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [scale, setScale] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [caption, setCaption] = useState('')
  const [captionStatus, setCaptionStatus] = useState<'idle' | 'saved' | 'error'>('idle')
  const stageRef = useRef<HTMLDivElement | null>(null)
  const urlRef = useRef<string | null>(null)
  const pointersRef = useRef(new Map<number, { x: number; y: number }>())
  const gestureRef = useRef<Gesture | null>(null)
  const lastGestureAtRef = useRef(0)
  const lastTapRef = useRef<{ at: number; x: number; y: number } | null>(null)
  const scaleRef = useRef(scale)
  const offsetRef = useRef(offset)
  const captionTimerRef = useRef<number | null>(null)

  useEffect(() => {
    scaleRef.current = scale
  }, [scale])

  useEffect(() => {
    offsetRef.current = offset
  }, [offset])

  // Load the stored photo and give the full-resolution blob its own object URL.
  useEffect(() => {
    if (!open) return
    let cancelled = false
    setPhoto(null)
    setUrl(null)
    setError(null)
    setCaption('')
    setCaptionStatus('idle')
    void getPhoto(photoId).then((result) => {
      if (cancelled) return
      if (!result.ok) {
        setError(result.error)
        return
      }
      if (!result.value) {
        setError('That photo is no longer stored on this device.')
        return
      }
      const objectUrl = URL.createObjectURL(result.value.blob)
      urlRef.current = objectUrl
      setPhoto(result.value)
      setCaption(result.value.caption)
      setUrl(objectUrl)
    })
    return () => {
      cancelled = true
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current)
        urlRef.current = null
      }
    }
  }, [open, photoId])

  useEffect(() => {
    setScale(1)
    setOffset({ x: 0, y: 0 })
  }, [photoId])

  useEffect(
    () => () => {
      if (captionTimerRef.current !== null) window.clearTimeout(captionTimerRef.current)
    },
    [],
  )

  const clampOffset = useCallback((next: { x: number; y: number }, nextScale: number) => {
    const stage = stageRef.current
    if (!stage) return next
    const limitX = (stage.clientWidth * (nextScale - 1)) / 2
    const limitY = (stage.clientHeight * (nextScale - 1)) / 2
    return {
      x: clamp(next.x, -limitX, limitX),
      y: clamp(next.y, -limitY, limitY),
    }
  }, [])

  const resetZoom = useCallback(() => {
    setScale(1)
    setOffset({ x: 0, y: 0 })
  }, [])

  const handlePointerDown = useCallback((event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture?.(event.pointerId)
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const points = [...pointersRef.current.values()]
    if (points.length === 1) {
      gestureRef.current = {
        start: { x: event.clientX, y: event.clientY },
        origin: offsetRef.current,
        moved: false,
        pinchDist: null,
      }
    } else if (points.length === 2) {
      gestureRef.current = {
        start: { x: event.clientX, y: event.clientY },
        origin: offsetRef.current,
        moved: true,
        pinchDist: distance(points[0], points[1]),
      }
      lastGestureAtRef.current = Date.now()
    }
  }, [])

  const handlePointerMove = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      const pointers = pointersRef.current
      if (!pointers.has(event.pointerId)) return
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
      const gesture = gestureRef.current
      if (!gesture) return
      const points = [...pointers.values()]

      if (points.length === 2) {
        const nextDistance = distance(points[0], points[1])
        if (gesture.pinchDist && gesture.pinchDist > 0) {
          const nextScale = clamp(
            scaleRef.current * (nextDistance / gesture.pinchDist),
            1,
            MAX_SCALE,
          )
          gesture.pinchDist = nextDistance
          gesture.moved = true
          lastGestureAtRef.current = Date.now()
          setScale(nextScale)
          setOffset(clampOffset(offsetRef.current, nextScale))
        }
        return
      }

      if (points.length === 1) {
        const dx = event.clientX - gesture.start.x
        const dy = event.clientY - gesture.start.y
        if (!gesture.moved && Math.hypot(dx, dy) > 6) gesture.moved = true
        if (gesture.moved && scaleRef.current > 1) {
          lastGestureAtRef.current = Date.now()
          setOffset(
            clampOffset({ x: gesture.origin.x + dx, y: gesture.origin.y + dy }, scaleRef.current),
          )
        }
      }
    },
    [clampOffset],
  )

  const handlePointerEnd = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      pointersRef.current.delete(event.pointerId)
      const gesture = gestureRef.current
      if (gesture?.moved) lastGestureAtRef.current = Date.now()
      if (pointersRef.current.size === 0) gestureRef.current = null
      if (event.type !== 'pointerup' || gesture?.moved) return

      // Double-tap toggles 1× ↔ 2×.
      const last = lastTapRef.current
      const now = Date.now()
      if (
        last &&
        now - last.at < 320 &&
        Math.hypot(last.x - event.clientX, last.y - event.clientY) < 32
      ) {
        lastTapRef.current = null
        const nextScale = scaleRef.current > 1 ? 1 : 2
        setScale(nextScale)
        setOffset(nextScale === 1 ? { x: 0, y: 0 } : clampOffset(offsetRef.current, nextScale))
      } else {
        lastTapRef.current = { at: now, x: event.clientX, y: event.clientY }
      }
    },
    [clampOffset],
  )

  const handleSurfaceClick = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      const target = event.target as HTMLElement | null
      if (!target) return
      if (target.closest('.lightbox__bar') || target.closest('.lightbox__image')) return
      // Never close on the tail of a pan / pinch gesture.
      if (Date.now() - lastGestureAtRef.current < GESTURE_GRACE_MS) return
      onClose()
    },
    [onClose],
  )

  const handleSaveCaption = useCallback(async () => {
    setCaptionStatus('idle')
    const result = await updatePhotoCaption(photoId, caption)
    if (!result.ok || !result.value) {
      setCaptionStatus('error')
      return
    }
    setPhoto(result.value)
    setCaption(result.value.caption)
    setCaptionStatus('saved')
    if (captionTimerRef.current !== null) window.clearTimeout(captionTimerRef.current)
    captionTimerRef.current = window.setTimeout(() => setCaptionStatus('idle'), 1800)
  }, [caption, photoId])

  if (!open) return null

  return (
    <div
      className="lightbox"
      style={{ zIndex }}
      role="dialog"
      aria-modal="true"
      aria-label={`Photo for ${tag}`}
      onClick={handleSurfaceClick}
    >
      <header className="lightbox__bar lightbox__bar--top">
        <button type="button" className="icon-button" onClick={onClose} aria-label="Close photo">
          <X size={20} aria-hidden="true" />
        </button>
        <div className="lightbox__titles">
          <strong>{tag}</strong>
          {photo ? (
            <span>
              {photo.width}×{photo.height}
            </span>
          ) : null}
        </div>
        <button
          type="button"
          className="icon-button"
          onClick={resetZoom}
          aria-label="Reset zoom"
          title="Reset zoom"
        >
          <Maximize2 size={18} aria-hidden="true" />
        </button>
      </header>

      <div
        ref={stageRef}
        className="lightbox__stage"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
      >
        {url ? (
          <img
            src={url}
            alt={photo?.caption || `Field photo of ${tag}`}
            className="lightbox__image"
            style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})` }}
            draggable={false}
          />
        ) : error ? (
          <p className="lightbox__message" role="alert">
            {error}
          </p>
        ) : (
          <p className="lightbox__message">Loading photo…</p>
        )}
      </div>

      <footer className="lightbox__bar lightbox__bar--bottom">
        <input
          className="lightbox__caption-input"
          type="text"
          value={caption}
          maxLength={200}
          placeholder="Caption (optional)"
          aria-label="Photo caption"
          onChange={(event) => {
            setCaption(event.target.value)
            setCaptionStatus('idle')
          }}
        />
        {captionStatus === 'error' ? (
          <span className="lightbox__caption-error" role="alert">
            Could not save
          </span>
        ) : null}
        <button
          type="button"
          className="action-button action-button--ghost"
          disabled={!photo || caption.trim() === (photo.caption ?? '')}
          onClick={() => void handleSaveCaption()}
        >
          {captionStatus === 'saved' ? 'Saved' : 'Save caption'}
        </button>
      </footer>
    </div>
  )
}

