import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  define: { __VERSION__: JSON.stringify(process.env.npm_package_version + "-" + new Date().toISOString().slice(0, 10)) },
  build: { target: "es2022", chunkSizeWarningLimit: 900 },
  plugins: [
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["img/*.png"],
      manifest: {
        name: "iPlay Route",
        short_name: "iPlay Route",
        description: "Roteirização das equipes técnicas da iPlay Telecom",
        lang: "pt-BR",
        start_url: "/",
        display: "standalone",
        background_color: "#14123A",
        theme_color: "#1F1A6E",
        icons: [
          { src: "/img/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/img/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/img/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        navigateFallbackDenylist: [/^\/api\//, /^\/__/],
        runtimeCaching: [
          {
            // blocos de mapa já vistos abrem sem baixar de novo
            urlPattern: /^https:\/\/([a-d]\.)?basemaps\.cartocdn\.com\/|^https:\/\/server\.arcgisonline\.com\/|^https:\/\/ibasemaps-api\.arcgis\.com\//,
            handler: "CacheFirst",
            options: { cacheName: "map-tiles", expiration: { maxEntries: 4000, maxAgeSeconds: 30 * 86400 }, cacheableResponse: { statuses: [0, 200] } },
          },
        ],
      },
    }),
  ],
});
