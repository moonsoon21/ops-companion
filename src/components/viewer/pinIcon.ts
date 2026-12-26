import L from 'leaflet'

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Read-only tag pin.
 *
 * `iconSize: [0, 0]` + `iconAnchor: [0, 0]` anchors the container's origin
 * exactly on the latlng; CSS centres the dot on that origin and floats the
 * label pill above it, so dots sit cleanly on the PNG markers.
 */
export function tagPinIcon(label: string): L.DivIcon {
  return L.divIcon({
    className: 'tag-pin',
    html: `<span class="tag-pin__label">${escapeHtml(label)}</span><span class="tag-pin__dot"></span>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  })
}
