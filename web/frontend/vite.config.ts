import { execSync } from 'node:child_process'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// The version the top bar shows. `make` passes VITE_APP_VERSION (a release
// its tag vX.Y.Z, any other build vX.Y.Z-<commit>); `pnpm dev` on its own
// works it out the same way from git.
function gitVersion(): string {
  const run = (cmd: string) => execSync(cmd, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  let tag = 'v0.0.0'
  try {
    tag = run("git describe --tags --abbrev=0 --match 'v[0-9]*'")
  } catch {
    // no tag yet
  }
  try {
    return `${tag}-${run('git rev-parse --short HEAD')}`
  } catch {
    return `${tag}-unknown`
  }
}

// In production the backend serves this app, so the API is on the same
// origin. `pnpm dev` serves it from Vite instead: forward /api (WebSockets
// included) to a backend on :8888, or VITE_DEV_API_TARGET.
// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'VITE_')
  const target = env.VITE_DEV_API_TARGET || 'http://localhost:8888'
  const version = process.env.VITE_APP_VERSION || env.VITE_APP_VERSION || gitVersion()
  return {
    plugins: [react()],
    define: {
      __APP_VERSION__: JSON.stringify(version),
    },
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
