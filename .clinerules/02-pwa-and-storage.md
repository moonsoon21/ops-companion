---
paths:
  - "vite.config.*"
  - "src/db/**"
  - "src/storage/**"
  - "public/**"
---
# PWA & Local Storage Rules

- Two-tier caching: precache app shell, fonts, icons, JSON files, and
  `models/*.glb` via Workbox (raise `maximumFileSizeToCacheInBytes` above the
  largest precached file). Cache `drawings/*.png` at runtime (`cache-first`)
  plus a "Download All Sheets Offline" button in Settings.
- Store static reference data in JSON. Store user notes, custom pins, and
  client-side compressed photos (~1200px WebP/JPEG) in IndexedDB—never
  `localStorage` (~5 MB cap).
- Provide a 1-tap JSON/ZIP Backup Export & Import so clearing Chrome site data
  cannot wipe field notes.
