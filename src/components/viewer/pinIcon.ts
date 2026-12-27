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
  /** Local-only tag (customTags) — square cyan dot + LOCAL micro-tag in the label. */
  local?: boolean
  /** Sits at a field-overridden position (pinOverrides). */
  moved?: boolean
  /** Armed for a tap-to-reposition move while Pin Mode is unlocked. */
  armed?: boolean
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
export function tagPinIcon({
  label,
  selected = false,
  inactive = false,
  local = false,
  moved = false,
  armed = false,
}: TagPinOptions): L.DivIcon {
  const className = [
    'tag-pin',
    selected ? 'is-selected' : '',
    inactive ? 'is-inactive' : '',
    local ? 'is-local' : '',
    moved ? 'is-moved' : '',
    armed ? 'is-armed' : '',
  ]
    .filter(Boolean)
    .join(' ')
  const badge = local ? '<span class="tag-pin__badge">LOCAL</span>' : ''
  const flag = moved ? '<span class="tag-pin__flag" aria-hidden="true"></span>' : ''
  return L.divIcon({
    className,
    html: `<span class="tag-pin__label">${badge}${escapeHtml(label)}</span><span class="tag-pin__dot"></span>${flag}`,
    iconSize: [44, 44],
    iconAnchor: [22, 22],
  })
}
