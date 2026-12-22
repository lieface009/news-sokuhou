import type { IncomingMessage, ServerResponse } from 'node:http'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

/** 開発中（npm run dev）も、本番と同じ /api/feed を動かす */
function devApi(): Plugin {
  return {
    name: 'dev-api',
    configureServer(server) {
      server.middlewares.use('/api/feed', async (req: IncomingMessage, res: ServerResponse) => {
        const { GET } = await server.ssrLoadModule('/api/feed.ts')
        const out: Response = await GET(new Request(new URL((req as IncomingMessage & { originalUrl?: string }).originalUrl ?? '/', 'http://localhost')))
        res.writeHead(out.status, Object.fromEntries(out.headers))
        res.end(await out.text())
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  build: { assetsInlineLimit: 0 }, // 細かい文字ファイルをCSSに埋め込まない
  define: { __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '7') },
  plugins: [
    react(),
    devApi(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'NEWS速報くん',
        short_name: 'NEWS速報くん',
        description: '3つのトピックを重ねて、交わる場所のニュースを探すアプリ',
        lang: 'ja',
        start_url: '/home',
        scope: '/',
        display: 'standalone',
        background_color: '#0a0c10',
        theme_color: '#0a0c10',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            // 日本語の文字は約120個のファイルに分かれている。使った分だけ端末に残す
            urlPattern: /\/assets\/.*\.woff2$/,
            handler: 'CacheFirst',
            options: { cacheName: 'fonts', expiration: { maxEntries: 400 } },
          },
        ],
      },
    }),
  ],
})
