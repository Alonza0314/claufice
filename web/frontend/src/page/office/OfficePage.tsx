import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Sidebar from '../../components/sidebar/Sidebar'
import Button from '../../components/button/button'
import EmployeeStatus from '../../components/employeeStatus/EmployeeStatus'
import { describeEvent } from '../../components/employeeStatus/events'
import NotificationContainer from '../../components/notifications/NotificationContainer'
import { useNotifications } from '../../hooks/useNotifications'
import { api, extractErrorMessage } from '../../apiClient'
import { PermissionMode, type Employee } from '../../api'
import styles from './office-page.module.css'

// same rule as the backend: the folder name is also the tmux session name
const folderPattern = /^[a-z0-9][a-z0-9-]{0,39}$/

const permissionOptions: { value: PermissionMode, label: string, hint: string }[] = [
  { value: PermissionMode.Manual, label: '每次詢問', hint: '改檔案、執行指令前都先問你' },
  { value: PermissionMode.AcceptEdits, label: '自動改檔案', hint: '改檔案不用問，執行指令仍要問' },
  { value: PermissionMode.Plan, label: '只規劃', hint: '只讀和規劃，不動手改' },
]

export default function OfficePage() {
  const navigate = useNavigate()
  const { errors, successes, addError, removeNotification } = useNotifications()

  const [employees, setEmployees] = useState<Employee[] | null>(null)
  const [name, setName] = useState('')
  const [folder, setFolder] = useState('')
  const [permissionMode, setPermissionMode] = useState<PermissionMode>(PermissionMode.Manual)
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    let cancelled = false
    function load() {
      api.listEmployees()
        .then((response) => {
          if (!cancelled) setEmployees(response.data.employees)
        })
        .catch((error: unknown) => {
          if (!cancelled) addError(extractErrorMessage(error, '讀不到員工名單'))
        })
    }
    load()
    const timer = setInterval(load, 5000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [addError])

  const folderInvalid = folder !== '' && !folderPattern.test(folder)
  const nameTrimmed = name.trim()

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!nameTrimmed || !folderPattern.test(folder)) return
    setCreating(true)
    try {
      const response = await api.createEmployee({ name: nameTrimmed, folder, permissionMode })
      navigate(`/employees/${encodeURIComponent(response.data.id)}`)
    } catch (error: unknown) {
      addError(extractErrorMessage(error, '建立員工失敗'))
      setCreating(false)
    }
  }

  return (
    <div className={styles.layout}>
      <NotificationContainer errors={errors} successes={successes} onClose={removeNotification} />
      <Sidebar />

      <main className={styles.content}>
        <header className={styles.header}>
          <h2>辦公室</h2>
          <p>每位員工都是一個在主機上跑的 claude，點進座位就能和他說話。</p>
        </header>

        <div className={styles.columns}>
          <section className={styles.panel} aria-labelledby="employees-title">
            <h3 id="employees-title" className={styles.panelTitle}>員工</h3>
            {employees === null && <p className={styles.muted}>載入中…</p>}
            {employees?.length === 0 && <p className={styles.muted}>辦公室還沒有人，從右邊新增第一位員工。</p>}
            {employees && employees.length > 0 && (
              <ul className={styles.list}>
                {employees.map((employee) => (
                  <li key={employee.id}>
                    <Link className={styles.row} to={`/employees/${encodeURIComponent(employee.id)}`}>
                      <span className={styles.rowMain}>
                        <span className={styles.name}>{employee.name}</span>
                        <span className={styles.folder}>{employee.id}</span>
                      </span>
                      <span className={styles.rowSide}>
                        <EmployeeStatus running={employee.running} />
                        <span className={styles.event}>{describeEvent(employee.lastEvent)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={`${styles.panel} ${styles.newPanel}`} aria-labelledby="new-title">
            <h3 id="new-title" className={styles.panelTitle}>新增員工</h3>
            <form className={styles.form} onSubmit={handleCreate}>
              <label className={styles.label} htmlFor="employee-name">名字</label>
              <input
                id="employee-name"
                className={styles.input}
                value={name}
                maxLength={40}
                onChange={(event) => setName(event.target.value)}
                required
              />

              <label className={styles.label} htmlFor="employee-folder">資料夾名稱</label>
              <input
                id="employee-folder"
                className={`${styles.input} ${folderInvalid ? styles.inputInvalid : ''}`}
                value={folder}
                maxLength={40}
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                aria-invalid={folderInvalid}
                aria-describedby="employee-folder-hint"
                onChange={(event) => setFolder(event.target.value)}
                required
              />
              <p id="employee-folder-hint" className={folderInvalid ? styles.hintError : styles.hint}>
                只能用小寫英文、數字、連字號（第一個字不能是連字號，最多 40 字）
              </p>

              <fieldset className={styles.fieldset}>
                <legend className={styles.label}>權限</legend>
                {permissionOptions.map((option) => (
                  <label key={option.value} className={styles.radio}>
                    <input
                      type="radio"
                      name="permissionMode"
                      value={option.value}
                      checked={permissionMode === option.value}
                      onChange={() => setPermissionMode(option.value)}
                    />
                    <span>
                      <span className={styles.radioLabel}>{option.label}</span>
                      <span className={styles.radioHint}>{option.hint}</span>
                    </span>
                  </label>
                ))}
              </fieldset>

              <div className={styles.actions}>
                <Button type="submit" disabled={creating || !nameTrimmed || !folderPattern.test(folder)}>
                  {creating ? '建立中…' : '建立並開始上班'}
                </Button>
              </div>
            </form>
          </section>
        </div>
      </main>
    </div>
  )
}
