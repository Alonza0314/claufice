import { useId, useState, type FormEvent } from 'react'
import type { Approval, Employee } from '../../api'
import { ApprovalDecisionDecisionEnum } from '../../api'
import Avatar from '../avatar/Avatar'
import { StatusPill } from '../employeeStatus/EmployeeStatus'
import { useOffice } from '../../office/officeContext'
import { useNow } from '../../hooks/useNow'
import { formatFull, formatRelative, formatRemaining } from '../../lib/employeeFormat'
import styles from './approval-card.module.css'

// the backend's limit on a deny reason
const maxReason = 500

interface ApprovalCardProps {
  approval: Approval
  // the employee as listed now (title); null when not read yet
  employee?: Employee | null
  // false where the employee is already shown around it (the seat's banner)
  showEmployee?: boolean
  // tighter, for the bell's dropdown
  compact?: boolean
}

// One pending permission request (快速批准): who, which tool, the one-line
// summary, the full tool input on demand, and 允許 / 拒絕 (with an optional
// reason told to claude). The terminal can answer the same dialog: whichever
// comes first wins, and a late answer here is told "already handled"
// (OfficeProvider.decide). The tool input is shown as plain text only.
export default function ApprovalCard({ approval, employee = null, showEmployee = true, compact = false }: ApprovalCardProps) {
  const { decide } = useOffice()
  const now = useNow(15_000)
  const uid = useId()
  const [busy, setBusy] = useState<'allow' | 'deny' | null>(null)
  const [denying, setDenying] = useState(false)
  const [reason, setReason] = useState('')

  const name = employee?.name ?? approval.employeeName
  const tool = approval.toolName || '工具'
  const remaining = formatRemaining(approval.expiresAt, now)
  const expired = remaining === '' && !Number.isNaN(Date.parse(approval.expiresAt))
  const locked = busy !== null || expired

  async function send(decision: ApprovalDecisionDecisionEnum, message?: string) {
    if (locked) return
    setBusy(decision)
    // settled: the card leaves the list; failed: try again
    const settled = await decide(approval.id, decision, message)
    if (!settled) setBusy(null)
  }

  function confirmDeny(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void send(ApprovalDecisionDecisionEnum.Deny, reason)
  }

  return (
    <article
      className={`${styles.card} ${compact ? styles.compact : ''}`}
      aria-label={`${name} 等你批准：要使用 ${tool}`}
    >
      {showEmployee && (
        <header className={styles.head}>
          <Avatar status="waiting" size={compact ? 32 : 38} />
          <span className={styles.who}>
            <span className={styles.name}>{name}</span>
            {employee?.title && <span className={styles.role}>{employee.title}</span>}
          </span>
          <StatusPill status="waiting" label="等你批准" size="sm" />
        </header>
      )}

      <div className={styles.ask}>
        <span className={styles.askText}>
          要使用 <code className={styles.tool}>{tool}</code>
        </span>
        <span className={styles.times}>
          <time dateTime={approval.createdAt} title={formatFull(approval.createdAt)}>
            {formatRelative(approval.createdAt, now)}
          </time>
          <span aria-hidden="true"> · </span>
          <span title={`${formatFull(approval.expiresAt)} 後只能在終端機回答`}>
            {expired ? '已逾時' : `${remaining}後改回終端機`}
          </span>
        </span>
      </div>

      {approval.summary ? (
        <code className={styles.summary}>{approval.summary}</code>
      ) : (
        <p className={styles.noSummary}>沒有摘要，展開看完整內容</p>
      )}

      {approval.toolInput && (
        <details className={styles.details}>
          <summary className={styles.detailsSummary}>完整內容</summary>
          {/* plain text: React escapes it, it is never parsed as HTML */}
          <pre className={styles.input}>{approval.toolInput}</pre>
        </details>
      )}

      {expired ? (
        <p className={styles.expired}>網頁上已經不能回答了，請到他的終端機回答。</p>
      ) : denying ? (
        <form className={styles.denyForm} onSubmit={confirmDeny}>
          <label className={styles.denyLabel} htmlFor={`${uid}-reason`}>
            拒絕原因 <span className={styles.optional}>選填，claude 會讀到</span>
          </label>
          <textarea
            id={`${uid}-reason`}
            className={styles.reason}
            value={reason}
            maxLength={maxReason}
            rows={2}
            placeholder="例如：先不要動 main 分支，改用新的分支"
            disabled={busy !== null}
            onChange={(event) => setReason(event.target.value)}
            autoFocus
          />
          <div className={styles.denyRow}>
            <span className={styles.counter}>{reason.length} / {maxReason}</span>
            <button
              type="button"
              className={styles.ghost}
              onClick={() => setDenying(false)}
              disabled={busy !== null}
            >
              取消
            </button>
            <button type="submit" className={styles.deny} disabled={busy !== null}>
              {busy === 'deny' ? '送出中…' : '確認拒絕'}
            </button>
          </div>
        </form>
      ) : (
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.allow}
            onClick={() => void send(ApprovalDecisionDecisionEnum.Allow)}
            disabled={locked}
            aria-label={`允許 ${name} 使用 ${tool}`}
          >
            {busy === 'allow' ? '送出中…' : '允許'}
          </button>
          <button
            type="button"
            className={styles.deny}
            onClick={() => setDenying(true)}
            disabled={locked}
            aria-label={`拒絕 ${name} 使用 ${tool}`}
          >
            拒絕
          </button>
        </div>
      )}
    </article>
  )
}
