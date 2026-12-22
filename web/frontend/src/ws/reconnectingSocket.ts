import { api, apiBaseUrl } from '../apiClient'

export type SocketState = 'connecting' | 'open' | 'reconnecting' | 'stopped'

export const socketStateLabels: Record<SocketState, string> = {
  connecting: '連線中…',
  open: '已連線',
  reconnecting: '重新連線中…',
  stopped: '已中斷',
}

export interface ReconnectingSocketOptions {
  // path under the API, e.g. /api/employees/x/terminal
  path: string
  binaryType?: BinaryType
  onOpen?: (ws: WebSocket) => void
  onMessage: (event: MessageEvent) => void
  // return true to stop reconnecting after this close
  shouldStop?: (event: CloseEvent) => boolean
  onState: (state: SocketState) => void
}

const maxDelayMs = 10_000

// openReconnectingSocket keeps a WebSocket to the API open: when it closes
// without us asking, it waits 1s, 2s, 4s, ... (at most 10s) and connects
// again. The browser never shows the handshake's status code, so before each
// retry it calls api.getMe(): a 401 there makes apiClient renew the session
// (or log out). Returns the function that closes it for good.
export function openReconnectingSocket(options: ReconnectingSocketOptions): () => void {
  const url = apiBaseUrl.replace(/^http/, 'ws') + options.path
  let disposed = false
  let ws: WebSocket | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let attempt = 0

  function connect() {
    if (disposed) return
    options.onState(attempt === 0 ? 'connecting' : 'reconnecting')
    const socket = new WebSocket(url)
    ws = socket
    if (options.binaryType) socket.binaryType = options.binaryType

    socket.onopen = () => {
      if (disposed) return
      attempt = 0
      options.onState('open')
      options.onOpen?.(socket)
    }
    socket.onmessage = (event) => {
      if (!disposed) options.onMessage(event)
    }
    socket.onclose = (event) => {
      if (ws === socket) ws = null
      if (disposed) return
      if (options.shouldStop?.(event)) {
        options.onState('stopped')
        return
      }
      options.onState('reconnecting')
      const delay = Math.min(1000 * 2 ** attempt, maxDelayMs)
      attempt++
      timer = setTimeout(() => {
        api.getMe()
          .catch(() => {
            // a 401 is apiClient's (renew or log out); anything else: retry
          })
          .finally(connect)
      }, delay)
    }
  }

  connect()

  return () => {
    disposed = true
    clearTimeout(timer)
    if (ws) {
      ws.onopen = null
      ws.onmessage = null
      ws.onclose = null
      ws.close(1000)
      ws = null
    }
  }
}
