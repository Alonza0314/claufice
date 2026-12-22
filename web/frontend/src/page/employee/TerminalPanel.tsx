import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Terminal, type ITheme } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import { openReconnectingSocket, socketStateLabels, type SocketState } from '../../ws/reconnectingSocket'
import type { ConnectionState } from './InfoPanel'
import styles from './terminal.module.css'

interface TerminalPanelProps {
  id: string
  running: boolean
  // bumped by every start: attach again even if `running` never looked false
  starts: number
  // changes when the employee newly needs an answer: focus the terminal so
  // the user can answer right away
  focusSignal: string
  // the tmux session ended
  onEnded: () => void
  onConnection: (state: ConnectionState) => void
  startButton: ReactNode
  // why the start button is off, shown under it; '' when it is not
  startNote?: string
}

// the backend closes with this when the tmux session is gone
const sessionEndedReason = 'session ended'

const fontFamily = "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, Menlo, Consolas, monospace"

// the brand, as a terminal
const theme: ITheme = {
  background: '#172c34',
  foreground: '#dceff5',
  cursor: '#8cc8d9',
  cursorAccent: '#172c34',
  selectionBackground: 'rgba(140, 200, 217, 0.3)',
  black: '#2b4a55',
  red: '#e57373',
  green: '#34a89a',
  yellow: '#eab854',
  blue: '#699eae',
  magenta: '#b39ddb',
  cyan: '#8cc8d9',
  white: '#dceff5',
  brightBlack: '#5a7f8c',
  brightRed: '#f29a9a',
  brightGreen: '#5cc8b9',
  brightYellow: '#f3cf7e',
  brightBlue: '#9cc4d2',
  brightMagenta: '#cdb9ea',
  brightCyan: '#b7dde8',
  brightWhite: '#f6fcfd',
}

export default function TerminalPanel({ id, running, starts, focusSignal, onEnded, onConnection, startButton, startNote = '' }: TerminalPanelProps) {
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
    let disposed = false
    const terminal = new Terminal({
      fontFamily,
      fontSize: 14,
      lineHeight: 1.15,
      cursorBlink: true,
      scrollback: 5000,
      theme,
    })
    const fit = new FitAddon()
    terminal.loadAddon(fit)
    terminalRef.current = terminal
    fitRef.current = fit

    const send = (message: object) => {
      const socket = socketRef.current
      if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message))
    }
    const dataListener = terminal.onData((data) => send({ type: 'input', data }))
    const resizeListener = terminal.onResize(({ cols, rows }) => send({ type: 'resize', cols, rows }))

    // fit whenever the box changes size (window, panels, ...); a box with
    // no size has nothing to fit
    const fitIfShown = () => {
      if (terminal.element && container.clientWidth > 0 && container.clientHeight > 0) fit.fit()
    }
    const observer = new ResizeObserver(fitIfShown)
    observer.observe(container)

    // open once the bundled mono font is there, so the cells are measured
    // with it (output written before that is kept in the buffer)
    const fontReady = document.fonts?.load("14px 'JetBrains Mono Variable'") ?? Promise.resolve()
    fontReady
      .catch(() => {
        // fall back to whatever font is there
      })
      .then(() => {
        if (disposed) return
        terminal.open(container)
        fitIfShown()
        terminal.focus()
      })

    return () => {
      disposed = true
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
        if (terminal.element && container && container.clientWidth > 0) fitRef.current?.fit()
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
    if (running && focusSignal) terminalRef.current?.focus()
  }, [focusSignal, running])

  const offDuty = !running || ended
  const shown: ConnectionState = offDuty ? 'off' : socketState

  const onConnectionRef = useRef(onConnection)
  useEffect(() => {
    onConnectionRef.current = onConnection
  }, [onConnection])
  useEffect(() => {
    onConnectionRef.current(shown)
  }, [shown])

  return (
    <div className={styles.frame}>
      <div className={styles.chrome}>
        <span className={styles.dots} aria-hidden="true"><i /><i /><i /></span>
        <span className={styles.title}>tmux://{id}</span>
        <span className={`${styles.state} ${styles[shown]}`} aria-live="polite">
          <span className={styles.light} aria-hidden="true" />
          {offDuty ? '沒在上班' : socketStateLabels[socketState]}
        </span>
      </div>
      <div className={styles.screen}>
        <div className={`${styles.terminal} ${offDuty ? styles.terminalOff : ''}`} ref={containerRef} />
        {offDuty && (
          <div className={styles.offDuty}>
            <p className={styles.offCode}>[session closed]</p>
            <p className={styles.offText}>沒在上班。按「上班」讓他回到座位。</p>
            {startButton}
            {startNote && <p className={styles.offText}>{startNote}。</p>}
          </div>
        )}
      </div>
    </div>
  )
}
