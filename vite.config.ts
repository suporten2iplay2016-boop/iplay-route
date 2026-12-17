import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  define: { __VERSION__: JSON.stringify(process.env.npm_package_version + "-" + new Date().toISOString().slice(0, 10)) },
  build: {
    target: "es2022", chunkSizeWarningLimit: 900,
    // Sistema iPlay: tela inicial (/), Rotas (/rotas), Tarefas (/tarefas) e Central de ajuda (/ajuda)
    rollupOptions: { input: { inicio: "index.html", rotas: "rotas.html", tarefas: "tarefas.html", ajuda: "ajuda.html" } },
  },
  plugins: [
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["img/*.png", "img/*.jpg"],
      manifest: {
        name: "Sistema iPlay",
        short_name: "Sistema iPlay",
        description: "Ferramentas da iPlay Telecom num só lugar: Rotas, Tarefas e Central de ajuda",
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
        // cada página tem o seu HTML; sem página única de reserva
        navigateFallback: null,
        // avisos com o sistema fechado (Web Push): public/push-sw.js
        importScripts: ["push-sw.js"],
        runtimeCaching: [
          {
            // fontes do Google: guardadas no computador, a troca de tela não espera baixar de novo
            urlPattern: /^https:\/\/fonts\.googleapis\.com\//,
            handler: "StaleWhileRevalidate",
            options: { cacheName: "google-fonts-css", expiration: { maxEntries: 10 } },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\//,
            handler: "CacheFirst",
            options: { cacheName: "google-fonts", expiration: { maxEntries: 40, maxAgeSeconds: 365 * 86400 }, cacheableResponse: { statuses: [0, 200] } },
          },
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
