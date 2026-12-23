import { ActivityKind, type ActivityEvent } from '../api'
import type { StatusKey } from '../components/employeeStatus/status'
import { t, type MessageKey } from '../i18n'

// One activity event (GET /api/events) as a short sentence for 「剛剛發生」,
// and the status color its dot borrows.

export function describeActivity(event: ActivityEvent): string {
  const name = event.employeeName || event.employeeId
  const detail = event.detail
  const say = (key: MessageKey, withDetail?: MessageKey) => (
    withDetail && detail ? t(withDetail, { name, detail }) : t(key, { name })
  )
  switch (event.kind) {
    case ActivityKind.Hired:
      return say('activity.hired')
    case ActivityKind.Started:
      return say(detail === 'resume' ? 'activity.resumed' : 'activity.started')
    case ActivityKind.Stopped:
      return say(detail === 'maxActive' ? 'activity.stoppedFull' : 'activity.stopped')
    case ActivityKind.Exited:
      return say('activity.exited', 'activity.exitedWhy')
    case ActivityKind.Finished:
      return say('activity.finished')
    case ActivityKind.Failed:
      return say('activity.failed')
    case ActivityKind.ApprovalRequested:
      // detail: "<tool>：<summary>"
      return say('activity.approvalRequested', 'activity.approvalRequestedTool')
    case ActivityKind.Approved:
      return say('activity.approved', 'activity.approvedTool')
    case ActivityKind.Denied:
      return say('activity.denied', 'activity.deniedTool')
    case ActivityKind.Dismissed:
      return say('activity.dismissed')
    case ActivityKind.Rehired:
      return say('activity.rehired')
    case ActivityKind.Deleted:
      return say('activity.deleted')
    default:
      return detail
        ? t('activity.otherDetail', { name, kind: event.kind, detail })
        : t('activity.other', { name, kind: event.kind })
  }
}

export function activityTone(event: ActivityEvent): StatusKey {
  switch (event.kind) {
    case ActivityKind.Started:
    case ActivityKind.Hired:
    case ActivityKind.Rehired:
    case ActivityKind.Approved:
      return 'working'
    case ActivityKind.ApprovalRequested:
      return 'waiting'
    case ActivityKind.Failed:
    case ActivityKind.Exited:
    case ActivityKind.Denied:
      return 'error'
    case ActivityKind.Finished:
      return 'review'
    default:
      return 'offline'
  }
}
