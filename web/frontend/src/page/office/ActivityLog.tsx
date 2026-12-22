import type { ActivityEvent } from '../../api'
import { activityTone, describeActivity } from '../../lib/activity'
import { formatFull, formatRelative } from '../../lib/employeeFormat'
import styles from './panels.module.css'

// 「剛剛發生」(D7): the latest activity, newest first.
export default function ActivityLog({ events, now }: { events: ActivityEvent[], now: number }) {
  return (
    <section className={styles.panel} aria-labelledby="activity-title">
      <div className={styles.head}>
        <h2 id="activity-title" className={styles.title}>剛剛發生</h2>
        <span className={styles.count}>{events.length > 0 ? `最近 ${events.length} 筆` : ''}</span>
      </div>

      {events.length === 0 ? (
        <p className={styles.empty}>還沒有任何動靜。</p>
      ) : (
        <ol className={styles.log}>
          {events.map((event) => {
            const text = describeActivity(event)
            return (
              <li key={event.id} className={`${styles.logItem} ${styles[activityTone(event)]}`}>
                <span className={styles.logDot} aria-hidden="true" />
                <span className={styles.logText} title={text}>{text}</span>
                <time className={styles.time} dateTime={event.at} title={formatFull(event.at)}>
                  {formatRelative(event.at, now)}
                </time>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
