import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// In production the backend serves this app, so the API is on the same
// origin. `pnpm dev` serves it from Vite instead: forward /api (WebSockets
// included) to a backend on :8888, or VITE_DEV_API_TARGET.
// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'VITE_')
  const target = env.VITE_DEV_API_TARGET || 'http://localhost:8888'
  return {
    plugins: [react()],
    server: {
      proxy: {
        '/api': {
          target,
          changeOrigin: true,
          ws: true,
          // changeOrigin rewrites Host but not Origin, and the backend
          // refuses a WebSocket whose Origin host differs from its Host:
          // make the upgrade request look like it came from the target
          configure: (proxy) => {
            proxy.on('proxyReqWs', (proxyReq) => {
              proxyReq.setHeader('origin', new URL(target).origin)
            })
          },
        },
      },
    },
  }
})
