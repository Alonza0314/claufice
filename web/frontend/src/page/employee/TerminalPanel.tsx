import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Terminal, type ITheme } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import { openReconnectingSocket, type SocketState } from '../../ws/reconnectingSocket'
import { useI18n, type MessageKey } from '../../i18n'
import Button from '../../components/button/button'
import type { ConnectionState } from './InfoPanel'
import styles from './terminal.module.css'

interface TerminalPanelProps {
  id: string
  // unset: the employee's claude session (/terminal); a number: that one of
  // their shells (/shells/N), which must exist already
  shell?: number
  // connect only while this is true (claude: on duty; shell: always)
  running: boolean
  // bumped by every start: attach again even if `running` never looked false
  starts: number
  // the panel is on screen (the other tab's panel stays mounted, hidden)
  visible: boolean
  // focus the terminal whenever this changes to a new non-empty value (and
  // the panel is on screen), e.g. when the employee newly needs an answer
  focusSignal: string
  // bumped to focus the terminal now (e.g. its tab was clicked); 0: never
  focusRequest?: number
  // the tmux session ended
  onEnded: () => void
  // a socket was opened (the shell exists now)
  onOpened?: () => void
  onConnection?: (state: ConnectionState) => void
  // shell: 「關閉分頁」 on the ended overlay
  onClose?: () => void
  // claude: shown on the off-duty overlay
  startButton?: ReactNode
  // why the start button is off, shown under it; '' when it is not
  startNote?: string
}

const socketStateKeys: Record<SocketState, MessageKey> = {
  connecting: 'seat.connection.connecting',
  open: 'seat.connection.open',
  reconnecting: 'seat.connection.reconnecting',
  stopped: 'seat.connection.stopped',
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

export default function TerminalPanel({
  id,
  shell,
  running,
  starts,
  visible,
  focusSignal,
  focusRequest = 0,
  onEnded,
  onOpened,
  onClose,
  onConnection,
  startButton,
  startNote = '',
}: TerminalPanelProps) {
  const { t } = useI18n()
  const containerRef = useRef<HTMLDivElement>(null)
  const terminalRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  const socketRef = useRef<WebSocket | null>(null)
  const [socketState, setSocketState] = useState<SocketState>('connecting')
  const [ended, setEnded] = useState(false)
  const isShell = shell !== undefined

  const onEndedRef = useRef(onEnded)
  const onOpenedRef = useRef(onOpened)
  const visibleRef = useRef(visible)
  // a focus asked for before the terminal was opened (font still loading)
  const wantFocusRef = useRef(!isShell)
  useEffect(() => {
    onEndedRef.current = onEnded
    onOpenedRef.current = onOpened
    visibleRef.current = visible
  }, [onEnded, onOpened, visible])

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
      // a shell's tmux takes the mouse (wheel scrolls its history): Shift-drag,
      // or Option-drag on a Mac, still selects text for the browser to copy
      macOptionClickForcesSelection: true,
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
        if (wantFocusRef.current && visibleRef.current) terminal.focus()
        wantFocusRef.current = false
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
      path: `/api/employees/${encodeURIComponent(id)}/${isShell ? `shells/${shell}` : 'terminal'}`,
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
        if (wantFocusRef.current && terminal.element && visibleRef.current) {
          terminal.focus()
          wantFocusRef.current = false
        }
        onOpenedRef.current?.()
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
  }, [id, isShell, shell, running, starts])

  // only a new signal focuses, not the panel coming back on screen; a hidden
  // panel never takes the focus (the user is on the other tab)
  useEffect(() => {
    if (!running || !focusSignal || !visibleRef.current) return
    const terminal = terminalRef.current
    if (terminal?.element) terminal.focus()
    else wantFocusRef.current = true
  }, [focusSignal, running])

  useEffect(() => {
    if (focusRequest === 0) return
    const terminal = terminalRef.current
    if (terminal?.element) terminal.focus()
    else wantFocusRef.current = true
  }, [focusRequest])

  // back on screen: the ResizeObserver refits when the box gets its size
  // again; fit once more here in case the size did not change meanwhile
  useEffect(() => {
    if (!visible) return
    const container = containerRef.current
    const terminal = terminalRef.current
    if (terminal?.element && container && container.clientWidth > 0 && container.clientHeight > 0) {
      fitRef.current?.fit()
    }
  }, [visible])

  // claude: off duty (or the session just ended); shell: the shell ended
  const offDuty = !isShell && (!running || ended)
  const shellEnded = isShell && ended
  const closed = offDuty || shellEnded
  const shown: ConnectionState = closed ? 'off' : socketState

  const onConnectionRef = useRef(onConnection)
  useEffect(() => {
    onConnectionRef.current = onConnection
  }, [onConnection])
  useEffect(() => {
    onConnectionRef.current?.(shown)
  }, [shown])

  let stateLabel = t(socketStateKeys[socketState])
  if (offDuty) stateLabel = t('seat.term.offDuty')
  else if (shellEnded) stateLabel = t('seat.term.ended')

  return (
    <div className={styles.frame}>
      <div className={styles.chrome}>
        <span className={styles.dots} aria-hidden="true"><i /><i /><i /></span>
        <span className={styles.title}>{isShell ? `shell://${id}/${shell}` : `tmux://${id}`}</span>
        <span className={`${styles.state} ${styles[shown]}`} aria-live="polite">
          <span className={styles.light} aria-hidden="true" />
          {stateLabel}
        </span>
      </div>
      <div className={styles.screen}>
        <div className={`${styles.terminal} ${closed ? styles.terminalOff : ''}`} ref={containerRef} />
        {offDuty && (
          <div className={styles.offDuty}>
            <p className={styles.offCode}>[session closed]</p>
            <p className={styles.offText}>{t('seat.term.offText')}</p>
            {startButton}
            {startNote && <p className={styles.offText}>{t('seat.term.note', { note: startNote })}</p>}
          </div>
        )}
        {shellEnded && (
          <div className={styles.offDuty}>
            <p className={styles.offCode}>[shell exited]</p>
            <p className={styles.offText}>{t('seat.term.shellEnded', { shell: shell ?? '' })}</p>
            {onClose && <Button variant="secondary" onClick={onClose}>{t('seat.term.closeTab')}</Button>}
          </div>
        )}
      </div>
    </div>
  )
}
