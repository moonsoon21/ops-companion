import L from 'leaflet'

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export interface TagPinOptions {
  label: string
  /** Highlighted as the selected pin (label stays visible at fit zoom). */
  selected?: boolean
  /** `inactive` / `dismantled` — dashed muted ring so it can never look live. */
  inactive?: boolean
}

/**
 * Tag pin marker.
 *
 * `iconSize: [44, 44]` + `iconAnchor: [22, 22]` centres a 44px box on the
 * latlng (matches the `--tap` thumb target); CSS centres the visual dot on
 * that same point and floats the label pill above it. The map-level
 * nearest-pin hit test in DrawingViewer resolves taps, so overlapping pins
 * (PT-104 / PI-104 at fit zoom) never steal each other's clicks.
 */
export function tagPinIcon({ label, selected = false, inactive = false }: TagPinOptions): L.DivIcon {
  const className = ['tag-pin', selected ? 'is-selected' : '', inactive ? 'is-inactive' : '']
    .filter(Boolean)
    .join(' ')
  return L.divIcon({
    className,
    html: `<span class="tag-pin__label">${escapeHtml(label)}</span><span class="tag-pin__dot"></span>`,
    iconSize: [44, 44],
    iconAnchor: [22, 22],
  })
}
