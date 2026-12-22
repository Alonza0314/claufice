import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import Button from '../../components/button/button'
import { api, extractErrorMessage } from '../../apiClient'
import type { ChatMessage, Employee } from '../../api'
import { openReconnectingSocket, socketStateLabels, type SocketState } from '../../ws/reconnectingSocket'
import styles from './employee-page.module.css'

// what the chat socket sends (docs/claude-office/phase1.md)
type ChatEvent =
  | { type: 'snapshot', messages: ChatMessage[] }
  | { type: 'append', messages: ChatMessage[] }
  | { type: 'reset' }
  | { type: 'status', running: boolean, lastEvent: string }

// the backend refuses a message over 100 KB
const maxMessageBytes = 100 * 1024
// "near the bottom": follow new messages only if the user hasn't scrolled up
const stickThresholdPx = 80

interface ChatPanelProps {
  id: string
  employee: Employee | null
  onStatus: (running: boolean, lastEvent: string) => void
  onShowTerminal: () => void
  onError: (message: string) => void
}

export default function ChatPanel({ id, employee, onStatus, onShowTerminal, onError }: ChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [socketState, setSocketState] = useState<SocketState>('connecting')
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const stickToBottom = useRef(true)

  // keep the latest callback without reopening the socket when it changes
  const onStatusRef = useRef(onStatus)
  useEffect(() => {
    onStatusRef.current = onStatus
  }, [onStatus])

  useEffect(() => {
    return openReconnectingSocket({
      path: `/api/employees/${encodeURIComponent(id)}/chat`,
      onState: setSocketState,
      onMessage: (event) => {
        if (typeof event.data !== 'string') return
        let data: ChatEvent
        try {
          data = JSON.parse(event.data) as ChatEvent
        } catch {
          return
        }
        switch (data.type) {
          case 'snapshot':
            stickToBottom.current = true
            setMessages(data.messages ?? [])
            break
          case 'append': {
            const incoming = data.messages ?? []
            setMessages((current) => {
              // never show the same transcript line twice
              const known = new Set(current.map((message) => message.id))
              return [...current, ...incoming.filter((message) => !known.has(message.id))]
            })
            break
          }
          case 'reset':
            setMessages([])
            break
          case 'status':
            onStatusRef.current(data.running, data.lastEvent ?? '')
            break
        }
      },
    })
  }, [id])

  // follow the conversation when the user is already at the bottom
  useLayoutEffect(() => {
    const list = listRef.current
    if (list && stickToBottom.current) list.scrollTop = list.scrollHeight
  }, [messages])

  function handleScroll() {
    const list = listRef.current
    if (!list) return
    stickToBottom.current = list.scrollHeight - list.scrollTop - list.clientHeight < stickThresholdPx
  }

  const running = employee?.running ?? false
  const needsTrust = running && employee?.lastEvent === ''
  const canSend = running && !sending && text.trim() !== ''

  async function send() {
    if (!canSend) return
    if (new TextEncoder().encode(text).length > maxMessageBytes) {
      onError('訊息太長了（上限 100 KB）')
      return
    }
    setSending(true)
    try {
      await api.sendMessage(id, { text })
      setText('')
      stickToBottom.current = true
    } catch (error: unknown) {
      onError(extractErrorMessage(error, '訊息沒送出去'))
    } finally {
      setSending(false)
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey) return
    // Enter while an IME (注音, ...) is composing picks a candidate: never send
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    event.preventDefault()
    void send()
  }

  return (
    <div className={styles.chat}>
      <p className={styles.connection} aria-live="polite">{socketStateLabels[socketState]}</p>

      {needsTrust && (
        <div className={styles.notice} role="status">
          <span>第一次上班時 claude 會先問是否信任這個資料夾，請切到「終端機」分頁回答。</span>
          <Button variant="secondary" onClick={onShowTerminal}>切到終端機</Button>
        </div>
      )}

      <div className={styles.messages} ref={listRef} onScroll={handleScroll}>
        {messages.length === 0 && <p className={styles.empty}>還沒有對話。</p>}
        {messages.map((message) => <ChatItem key={message.id} message={message} />)}
      </div>

      <form
        className={styles.composer}
        onSubmit={(event) => {
          event.preventDefault()
          void send()
        }}
      >
        <textarea
          className={styles.textarea}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={running ? '輸入訊息，Enter 送出，Shift+Enter 換行' : '員工沒在上班，按「上班」後才能傳訊息'}
          aria-label="訊息"
          rows={3}
          disabled={!running}
        />
        <div className={styles.composerSide}>
          {!running && <span className={styles.composerHint}>沒在上班</span>}
          <Button type="submit" disabled={!canSend}>{sending ? '送出中…' : '送出'}</Button>
        </div>
      </form>
    </div>
  )
}

function ChatItem({ message }: { message: ChatMessage }) {
  if (message.kind === 'text') {
    const mine = message.role === 'user'
    return (
      <div className={`${styles.bubbleRow} ${mine ? styles.bubbleRowMine : ''}`}>
        <div className={`${styles.bubble} ${mine ? styles.bubbleMine : styles.bubbleTheirs}`}>
          {message.text}
        </div>
      </div>
    )
  }

  // tool_use / tool_result: a small card, collapsed to its first line
  const firstLine = message.text.split('\n', 1)[0]
  const label = message.toolName || (message.kind === 'tool_use' ? '工具' : '結果')
  return (
    <details className={`${styles.toolCard} ${message.isError ? styles.toolCardError : ''}`}>
      <summary className={styles.toolSummary}>
        <span className={styles.toolKind}>{message.kind === 'tool_use' ? '使用工具' : '工具結果'}</span>
        <span className={styles.toolName}>{label}</span>
        {message.isError && <span className={styles.toolError}>錯誤</span>}
        <span className={styles.toolLine}>{firstLine}</span>
      </summary>
      <pre className={styles.toolText}>{message.text}</pre>
    </details>
  )
}
