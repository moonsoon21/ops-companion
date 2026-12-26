---
paths:
  - "src/components/pid/**"
  - "src/components/viewer3d/**"
  - "src/types/**"
---
# Drawing & 3D Coordinate Conventions

- 2D pins (Leaflet `L.CRS.Simple`): store normalized `[0.0–1.0]` coordinates
  (relative to image width/height), never screen pixels.
- Edit/Pin Mode must sit behind an explicit locked toggle to prevent accidental
  thumb edits.
- 3D viewer (Three.js): Y-up axis, `1 unit = 1 meter`. Reference equipment and
  decks by exact mesh name from `tags.json` (e.g., `C_101`, `DECK_03`).
- Dispose Three.js geometries, materials, textures, and renderers on unmount
  so Android WebView memory stays stable (Poco F3 / Realme C67).
- Default tag search to `status === "active"`; hide `inactive` and
  `dismantled` unless toggled on.
