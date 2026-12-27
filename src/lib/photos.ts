/**
 * Client-side photo pipeline: decode → downscale on a <canvas> → JPEG blob.
 * No external library, no upload — the blob goes straight into IndexedDB.
 */

export const PHOTO_MAX_EDGE = 1280
export const PHOTO_QUALITY = 0.75
export const THUMB_MAX_EDGE = 320
export const THUMB_QUALITY = 0.7
export const PHOTO_MIME = 'image/jpeg'

export interface CompressedPhoto {
  blob: Blob
  thumb: Blob
  width: number
  height: number
}

interface DecodedImage {
  source: CanvasImageSource
  width: number
  height: number
  release: () => void
}

function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.decoding = 'async'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Could not read that image file.'))
    image.src = url
  })
}

async function decodeImage(file: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file)
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close(),
      }
    } catch {
      // Fall through to the <img> decoder (older WebViews, odd formats).
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const image = await loadImageElement(url)
    if (!image.naturalWidth || !image.naturalHeight) {
      throw new Error('That image has no readable pixels.')
    }
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      release: () => URL.revokeObjectURL(url),
    }
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error instanceof Error ? error : new Error('Could not read that image file.')
  }
}

interface RenderedJpeg {
  blob: Blob
  width: number
  height: number
}

async function renderJpeg(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  maxEdge: number,
  quality: number,
): Promise<RenderedJpeg> {
  const scale = Math.min(1, maxEdge / Math.max(sourceWidth, sourceHeight))
  const width = Math.max(1, Math.round(sourceWidth * scale))
  const height = Math.max(1, Math.round(sourceHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas is unavailable in this browser.')
  // JPEG has no alpha channel — flatten transparent PNGs onto white.
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)
  context.drawImage(source, 0, 0, width, height)
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, PHOTO_MIME, quality)
  })
  // Release the backing store as soon as the pixels have been encoded.
  canvas.width = 0
  canvas.height = 0
  if (!blob) throw new Error('Could not compress that image.')
  return { blob, width, height }
}

/**
 * Downscale + JPEG-compress an operator photo. Produces the stored
 * `~1280px / q0.75` blob plus a small thumbnail for the grid. Throws a
 * readable Error for non-images or undecodable files.
 */
export async function compressImage(file: Blob): Promise<CompressedPhoto> {
  if (!(file instanceof Blob)) throw new Error('No image file selected.')
  const decoded = await decodeImage(file)
  try {
    const main = await renderJpeg(
      decoded.source,
      decoded.width,
      decoded.height,
      PHOTO_MAX_EDGE,
      PHOTO_QUALITY,
    )
    const thumb = await renderJpeg(
      decoded.source,
      decoded.width,
      decoded.height,
      THUMB_MAX_EDGE,
      THUMB_QUALITY,
    )
    return { blob: main.blob, thumb: thumb.blob, width: main.width, height: main.height }
  } finally {
    decoded.release()
  }
}

/** Photo primary key — `crypto.randomUUID()` when available (secure context). */
export function newPhotoId(): string {
  const cryptoRef = globalThis.crypto
  if (cryptoRef && typeof cryptoRef.randomUUID === 'function') return cryptoRef.randomUUID()
  return `photo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error('Could not read image data.'))
    }
    reader.onerror = () => reject(reader.error ?? new Error('Could not read image data.'))
    reader.readAsDataURL(blob)
  })
}
