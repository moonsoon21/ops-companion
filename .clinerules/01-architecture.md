# Project Architecture & Constraints

- App: Offline-first Android mobile PWA (target viewport 393–412px portrait,
  thumb-zone controls, dark mode default for night shifts).
- Stack: React + Vite, Leaflet (`L.CRS.Simple`), Three.js, IndexedDB (`Dexie`
  or `idb`), `vite-plugin-pwa`. Ask before adding heavy dependencies.
- Zero-CDN / Air-gapped: bundle all fonts, icons, CSS, and JS locally.
  No Google Fonts, unpkg, cdnjs, or external API calls.
- Data isolation: all drawings, `.glb` models, `manifest.json`, and `tags.json`
  live inside `public/unit-data/`. Build strictly against synthetic dummy data.
- Explicit non-goals: no login, cloud sync, OCR, AR camera overlays, live DCS
  integration, or shift handover logs.
