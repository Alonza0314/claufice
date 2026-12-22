import { useCallback, type CSSProperties } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import TopBar from '../../components/topbar/TopBar'
import Button from '../../components/button/button'
import Avatar from '../../components/avatar/Avatar'
import { StatusPill } from '../../components/employeeStatus/EmployeeStatus'
import { deriveStatus } from '../../components/employeeStatus/status'
import { describeEvent } from '../../components/employeeStatus/events'
import NotificationContainer from '../../components/notifications/NotificationContainer'
import { useNotifications } from '../../hooks/useNotifications'
import { api, extractErrorMessage } from '../../apiClient'
import type { Employee } from '../../api'
import { refreshMs, useOffice } from '../../office/officeContext'
import HireDialog, { type HireInput } from './HireDialog'
import { formatRelative, permissionLabel } from '../../lib/employeeFormat'
import heroUrl from '../../assets/claufice-hero.jpg'
import styles from './office-page.module.css'

function formatClock(ms: number): string {
  return new Date(ms).toLocaleTimeString('zh-TW', { hour12: false })
}

function DeskCard({ employee, now, index }: { employee: Employee, now: number, index: number }) {
  const status = deriveStatus(employee)
  const ago = formatRelative(employee.lastEventAt, now)
  return (
    <li className={styles.deskItem} style={{ animationDelay: `${Math.min(index, 12) * 45}ms` }}>
      <Link
        className={`${styles.desk} ${styles[status.key]}`}
        to={`/employees/${encodeURIComponent(employee.id)}`}
        aria-label={`${employee.name}${employee.title ? `（${employee.title}）` : ''}，${status.label}：${status.detail}`}
      >
        <div className={styles.deskTop}>
          <Avatar status={status.key} size={64} />
          <div className={styles.who}>
            <span className={styles.name}>{employee.name}</span>
            {employee.title && <span className={styles.role}>{employee.title}</span>}
            <span className={styles.folder}>~/office/{employee.id}</span>
            <StatusPill status={status.key} label={status.label} size="sm" />
          </div>
        </div>
        <p className={styles.detail} title={describeEvent(employee.lastEvent, employee.lastEventDetail)}>{status.detail}</p>
        <div className={styles.deskFoot}>
          <span className={styles.mode}>{permissionLabel(employee.permissionMode)}</span>
          {ago && employee.lastEventAt && (
            <time className={styles.ago} dateTime={employee.lastEventAt}>{ago}</time>
          )}
        </div>
        <span className={styles.enter} aria-hidden="true">→</span>
      </Link>
    </li>
  )
}

export default function OfficePage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { errors, successes, addError, removeNotification } = useNotifications()
  // the shared office watcher (OfficeProvider) reads the team for every page
  const { employees: team, loading, error, syncedAt, refresh, attention } = useOffice()
  const employees = loading ? null : team

  // the hire dialog lives in the URL (?hire=1), so the top bar can open it
  const hireOpen = searchParams.get('hire') === '1'

  const openHire = useCallback(() => {
    setSearchParams((params) => {
      const next = new URLSearchParams(params)
      next.set('hire', '1')
      return next
    })
  }, [setSearchParams])

  const closeHire = useCallback(() => {
    setSearchParams((params) => {
      const next = new URLSearchParams(params)
      next.delete('hire')
      return next
    }, { replace: true })
  }, [setSearchParams])

  async function handleCreate(input: HireInput) {
    try {
      const response = await api.createEmployee(input)
      void refresh()
      navigate(`/employees/${encodeURIComponent(response.data.id)}`)
    } catch (error: unknown) {
      addError(extractErrorMessage(error, '建立員工失敗'))
      // the backend may have created the employee but failed to start them:
      // then they are in the list, and the dialog has done its job
      const list = await refresh()
      if (list?.some((employee) => employee.id === input.folder)) closeHire()
    }
  }

  const statuses = (employees ?? []).map((employee) => deriveStatus(employee).key)
  const total = statuses.length
  // a session that ended on its own (意外結束) is not at work
  const onDuty = (employees ?? []).filter((employee) => employee.running).length
  const working = statuses.filter((key) => key === 'working').length
  const needsYou = attention.length
  const failed = attention.filter((employee) => deriveStatus(employee).key === 'error').length
  const loaded = employees !== null
  const show = (value: number) => (loaded ? String(value) : '–')
  const dutyShare = total > 0 ? onDuty / total : 0

  return (
    <div className={styles.layout}>
      <NotificationContainer errors={errors} successes={successes} onClose={removeNotification} />
      <TopBar />

      <main className={styles.content}>
        <section className={styles.hero} aria-label="辦公室概況">
          {/* the headline is baked into the left of the image */}
          <figure className={styles.heroVisual}>
            <img
              className={styles.heroImage}
              src={heroUrl}
              alt="Claude Office：Every session, a teammate."
              width={1913}
              height={822}
            />
            <figcaption className={styles.heroHud} aria-hidden="true">
              <span className={styles.liveDot} />LIVE · ~/office
            </figcaption>
          </figure>

          <div className={styles.stats}>
            <div className={styles.statsHead}>
              <p className={styles.kickerDark}>// OFFICE STATUS</p>
              <p className={styles.sessions}>
                SESSIONS <strong>{show(onDuty)}</strong><span className={styles.sessionsTotal}>/{show(total)}</span>
              </p>
              <div
                className={styles.meter}
                role="meter"
                aria-label="上班中的員工"
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={onDuty}
              >
                <span className={styles.meterFill} style={{ '--share': dutyShare } as CSSProperties} />
              </div>
            </div>

            <dl className={styles.statGrid}>
              <div className={styles.stat}>
                <dt>員工</dt>
                <dd>{show(total)}</dd>
              </div>
              <div className={styles.stat}>
                <dt><span className={`${styles.statDot} ${styles.dotIdle}`} aria-hidden="true" />上班中</dt>
                <dd>{show(onDuty)}</dd>
              </div>
              <div className={styles.stat}>
                <dt><span className={`${styles.statDot} ${styles.dotWorking}`} aria-hidden="true" />工作中</dt>
                <dd>{show(working)}</dd>
              </div>
              <div className={`${styles.stat} ${needsYou > 0 ? styles.statAlert : ''}`}>
                <dt><span className={`${styles.statDot} ${styles.dotWaiting}`} aria-hidden="true" />等你處理</dt>
                <dd>
                  {show(needsYou)}
                  {failed > 0 && <span className={styles.statNote}>含 {failed} 個出錯</span>}
                </dd>
              </div>
            </dl>

            <p className={styles.sync}>
              <span className={styles.syncDot} aria-hidden="true" />
              {syncedAt ? `SYNC ${formatClock(syncedAt)}` : 'SYNCING…'}
              <span className={styles.syncEvery}>
                {error ? `更新失敗：${error}` : `每 ${refreshMs / 1000} 秒更新`}
              </span>
            </p>
          </div>
        </section>

        <section className={styles.seats} aria-labelledby="seats-title">
          <div className={styles.sectionHead}>
            <div>
              <p className={styles.kicker}>// TEAM</p>
              <h2 id="seats-title" className={styles.sectionTitle}>座位</h2>
            </div>
            {loaded && total > 0 && (
              <p className={styles.sectionMeta}>點座位進去，在他的終端機裡交代工作</p>
            )}
          </div>

          {!loaded && (
            <ul className={styles.grid} aria-busy="true" aria-label="載入中">
              {[0, 1, 2].map((key) => (
                <li key={key} className={styles.skeleton} />
              ))}
            </ul>
          )}

          {loaded && total === 0 && (
            <div className={styles.empty}>
              <div className={styles.emptyAvatar}>
                <Avatar status="idle" size={120} />
              </div>
              <div className={styles.emptyBody}>
                <p className={styles.kicker}>// 0 SESSIONS</p>
                <h3 className={styles.emptyTitle}>辦公室還空著，聘用第一位隊友吧</h3>
                <p className={styles.emptyText}>
                  每位員工都是一個在主機上跑的 claude，有自己的資料夾和終端機。
                  交代工作、看他動手，需要你決定時他會舉手。
                </p>
                <ul className={styles.emptyChips} aria-label="每位員工有">
                  <li>tmux session</li>
                  <li>~/office/&lt;資料夾&gt;</li>
                  <li>即時狀態</li>
                </ul>
                <Button onClick={openHire}>＋ 新增第一位員工</Button>
              </div>
            </div>
          )}

          {employees && total > 0 && (
            <ul className={styles.grid}>
              {employees.map((employee, index) => (
                <DeskCard key={employee.id} employee={employee} now={syncedAt ?? 0} index={index} />
              ))}
              <li className={styles.deskItem} style={{ animationDelay: `${Math.min(total, 12) * 45}ms` }}>
                <button type="button" className={styles.emptyDesk} onClick={openHire}>
                  <span className={styles.plus} aria-hidden="true">＋</span>
                  <span className={styles.emptyDeskTitle}>新增員工</span>
                  <span className={styles.emptyDeskHint}>這張桌子還空著</span>
                </button>
              </li>
            </ul>
          )}
        </section>
      </main>

      {hireOpen && <HireDialog onClose={closeHire} onSubmit={handleCreate} />}
    </div>
  )
}
