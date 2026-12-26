const BASE_URL = import.meta.env.BASE_URL.endsWith('/')
  ? import.meta.env.BASE_URL
  : `${import.meta.env.BASE_URL}/`

/** Resolve a path inside `public/unit-data/` against the deployed base URL. */
export function unitDataUrl(path: string): string {
  return `${BASE_URL}unit-data/${path.replace(/^\/+/, '')}`
}
