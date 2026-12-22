import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import { openReconnectingSocket, socketStateLabels, type SocketState } from '../../ws/reconnectingSocket'
import styles from './employee-page.module.css'

interface TerminalPanelProps {
  id: string
  running: boolean
  // bumped by every start: attach again even if `running` never looked false
  starts: number
  visible: boolean
  // the tmux session ended
  onEnded: () => void
  startButton: ReactNode
}

// the backend closes with this when the tmux session is gone
const sessionEndedReason = 'session ended'

export default function TerminalPanel({ id, running, starts, visible, onEnded, startButton }: TerminalPanelProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const terminalRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  const socketRef = useRef<WebSocket | null>(null)
  const [socketState, setSocketState] = useState<SocketState>('connecting')
  const [ended, setEnded] = useState(false)

  const onEndedRef = useRef(onEnded)
  useEffect(() => {
    onEndedRef.current = onEnded
  }, [onEnded])

  // one terminal for the life of the seat; the socket comes and goes
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const terminal = new Terminal({
      fontFamily: '"JetBrains Mono", monospace',
      fontSize: 14,
      cursorBlink: true,
      scrollback: 5000,
      theme: { background: '#16243a', foreground: '#e6edf6', cursor: '#ffd23f' },
    })
    const fit = new FitAddon()
    terminal.loadAddon(fit)
    terminal.open(container)
    terminalRef.current = terminal
    fitRef.current = fit

    const send = (message: object) => {
      const socket = socketRef.current
      if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message))
    }
    const dataListener = terminal.onData((data) => send({ type: 'input', data }))
    const resizeListener = terminal.onResize(({ cols, rows }) => send({ type: 'resize', cols, rows }))

    // fit whenever the box changes size (window, tab shown again, ...);
    // a hidden tab has no size, nothing to fit then
    const observer = new ResizeObserver(() => {
      if (container.clientWidth > 0 && container.clientHeight > 0) fit.fit()
    })
    observer.observe(container)

    return () => {
      observer.disconnect()
      dataListener.dispose()
      resizeListener.dispose()
      terminal.dispose()
      terminalRef.current = null
      fitRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!running) return
    const close = openReconnectingSocket({
      path: `/api/employees/${encodeURIComponent(id)}/terminal`,
      binaryType: 'arraybuffer',
      onState: (state) => {
        setSocketState(state)
        if (state !== 'stopped') setEnded(false)
      },
      onOpen: (socket) => {
        socketRef.current = socket
        const terminal = terminalRef.current
        if (!terminal) return
        // tmux redraws the whole screen on attach
        terminal.reset()
        const container = containerRef.current
        if (container && container.clientWidth > 0) fitRef.current?.fit()
        socket.send(JSON.stringify({ type: 'resize', cols: terminal.cols, rows: terminal.rows }))
      },
      onMessage: (event) => {
        if (event.data instanceof ArrayBuffer) {
          terminalRef.current?.write(new Uint8Array(event.data))
        } else if (typeof event.data === 'string') {
          terminalRef.current?.write(event.data)
        }
      },
      shouldStop: (event) => {
        socketRef.current = null
        if (event.code === 1000 && event.reason === sessionEndedReason) {
          setEnded(true)
          onEndedRef.current()
          return true
        }
        return false
      },
    })
    return () => {
      socketRef.current = null
      close()
    }
  }, [id, running, starts])

  useEffect(() => {
    if (visible && running) terminalRef.current?.focus()
  }, [visible, running])

  const offDuty = !running || ended

  return (
    <div className={styles.terminalWrap}>
      <p className={styles.connection} aria-live="polite">
        {offDuty ? '沒在上班' : socketStateLabels[socketState]}
      </p>
      {offDuty && (
        <div className={styles.offDuty}>
          <span>沒在上班。按「上班」讓他回到座位。</span>
          {startButton}
        </div>
      )}
      <div className={`${styles.terminal} ${offDuty ? styles.terminalOff : ''}`} ref={containerRef} />
    </div>
  )
}
