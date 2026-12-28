import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Two-tier offline caching (see .clinerules/02-pwa-and-storage.md):
//  - tier 1: precache the app shell, icons, unit-data JSON and any models/*.glb
//  - tier 2: runtime CacheFirst for unit-data/drawings/*.png (never precached)
export default defineConfig({
  // Emit imported CSS images (Leaflet's layer/marker PNGs) as real files under
  // dist/assets/ instead of inlining them as data URIs, so the `assets/*.png`
  // precache glob has something to match and no emitted asset stays uncached.
  build: {
    assetsInlineLimit: 0,
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      // apple-touch-icon is not in manifest.icons, so it is added here; the
      // manifest icons themselves are injected once by `includeManifestIcons`
      // (default true) — never list them in globPatterns as well.
      includeAssets: ['icons/apple-touch-icon.png'],
      manifest: {
        name: 'Ops Companion',
        short_name: 'Ops Companion',
        description: 'Offline field reference — P&IDs, plot plan, and unit tags',
        lang: 'en',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#0B0F14',
        background_color: '#0B0F14',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: '/icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // Precache sources are deliberately disjoint (verified in dist/sw.js):
        //   - this glob: shell js/css/html, unit-data/*.json, any models/*.glb,
        //     and Vite-emitted assets/*.png
        //   - plugin `includeManifestIcons`: icons/icon-*.png (from manifest.icons)
        //   - plugin `includeAssets`: icons/apple-touch-icon.png
        //   - plugin: manifest.webmanifest + registerSW.js
        // Never add `icons/*.png` or `**/*.webmanifest` here: those would be
        // precached twice.
        globPatterns: [
          '**/*.{js,css,html,ico,svg,json,glb,woff2}',
          'assets/*.png',
        ],
        // Large synthetic sheets stay out of precache; they are cached at
        // runtime by the CacheFirst route below.
        globIgnores: ['**/unit-data/drawings/**'],
        // 10 MiB: headroom for a large real tags.json / models/*.glb while the
        // drawings stay out of precache (runtime CacheFirst below).
        maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
        navigateFallback: '/index.html',
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: /\/unit-data\/drawings\/.*\.png$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'drawings-v1',
              expiration: { maxEntries: 100 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
})
