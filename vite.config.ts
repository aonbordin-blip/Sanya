import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'app-icon.png'],
        manifest: {
          id: '/',
          name: 'อุ่นใจ ให้ยืม — สัญญาชัดเจน อุ่นใจทุกการยืม',
          short_name: 'อุ่นใจ ให้ยืม',
          description: 'อุ่นใจ ให้ยืม — สัญญาชัดเจน อุ่นใจทุกการยืม แพลตฟอร์มจัดทำและบริหารสัญญากู้ยืมเงินส่วนบุคคลตามกฎหมายไทย',
          theme_color: '#062B59',
          background_color: '#062B59',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png?v=5',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png?v=5',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png?v=5',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          skipWaiting: true,
          clientsClaim: true,
          navigateFallbackDenylist: [/^\/api\//],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          runtimeCaching: [
            {
              urlPattern: /\/api\/.*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
        },
      }),
      // In dev environments with HMR disabled (e.g. DISABLE_HMR=true), vite-plugin-pwa's
      // injected register-dev-sw module calls import.meta.hot.send() on a disconnected
      // HMR client, triggering SendBeforeConnectError. Strip that HMR-only script while
      // preserving /manifest.webmanifest serving in dev and full SW generation in builds.
      (() => {
        let hmrDisabled = process.env.DISABLE_HMR === 'true';
        return {
          name: 'pwa-disable-hmr-dev-sw-script',
          apply: 'serve' as const,
          enforce: 'post' as const,
          configResolved(config: {server: {hmr?: boolean | object}}) {
            hmrDisabled = config.server.hmr === false;
          },
          transformIndexHtml: {
            order: 'post' as const,
            handler(html: string): string {
              if (!hmrDisabled) {
                return html;
              }
              return html.replace(
                /<script\s+id="vite-plugin-pwa:register-dev-sw"[\s\S]*?<\/script>\s*/i,
                '',
              );
            },
          },
        };
      })(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
