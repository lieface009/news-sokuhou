import type { IncomingMessage, ServerResponse } from 'node:http'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

/** 開発中（npm run dev）も、本番と同じ /api を動かす */
function devApi(): Plugin {
  return {
    name: 'dev-api',
    configureServer(server) {
      for (const name of ['feed', 'papers', 'ai', 'voice']) {
        server.middlewares.use(`/api/${name}`, async (req: IncomingMessage & { originalUrl?: string }, res: ServerResponse) => {
          const mod = await server.ssrLoadModule(`/api/${name}.ts`)
          const handler = mod[req.method ?? 'GET'] as ((r: Request) => Promise<Response>) | undefined
          if (!handler) return res.writeHead(405).end()
          const chunks: Buffer[] = []
          for await (const c of req) chunks.push(c as Buffer)
          const body = req.method === 'POST' ? Buffer.concat(chunks).toString() : undefined
          const out = await handler(new Request(new URL(req.originalUrl ?? '/', 'http://localhost'), { method: req.method, body }))
          res.writeHead(out.status, Object.fromEntries(out.headers))
          res.end(Buffer.from(await out.arrayBuffer()))
        })
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  build: { assetsInlineLimit: 0 }, // 細かい文字ファイルをCSSに埋め込まない
  define: { __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '8'), __BUILT_AT__: Date.now() },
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
