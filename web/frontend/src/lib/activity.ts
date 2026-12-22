import { ActivityKind, type ActivityEvent } from '../api'
import type { StatusKey } from '../components/employeeStatus/status'

// One activity event (GET /api/events) as a short sentence for 「剛剛發生」,
// and the status color its dot borrows.

export function describeActivity(event: ActivityEvent): string {
  const name = event.employeeName || event.employeeId
  const detail = event.detail
  switch (event.kind) {
    case ActivityKind.Hired:
      return `${name} 入職了`
    case ActivityKind.Started:
      return detail === 'resume' ? `${name} 開機後回來上班` : `${name} 開始上班`
    case ActivityKind.Stopped:
      return detail === 'maxActive' ? `${name} 沒有上班：同時上班的人數已滿` : `${name} 下班了`
    case ActivityKind.Exited:
      return detail ? `${name} 的 claude 自己結束了（${detail}）` : `${name} 的 claude 自己結束了`
    case ActivityKind.Finished:
      return `${name} 做完了一件工作`
    case ActivityKind.Failed:
      return `${name} 的工作出錯了`
    case ActivityKind.ApprovalRequested:
      // detail: "<tool>：<summary>"
      return detail ? `${name} 想要使用 ${detail}` : `${name} 想要使用工具`
    case ActivityKind.Approved:
      return detail ? `你允許了 ${name} 使用 ${detail}` : `你允許了 ${name} 的請求`
    case ActivityKind.Denied:
      return detail ? `你拒絕了 ${name} 使用 ${detail}` : `你拒絕了 ${name} 的請求`
    case ActivityKind.Dismissed:
      return `${name} 被解僱了`
    case ActivityKind.Rehired:
      return `${name} 重新聘用回來了`
    case ActivityKind.Deleted:
      return `${name} 的資料夾已永久刪除`
    default:
      return detail ? `${name}：${event.kind}（${detail}）` : `${name}：${event.kind}`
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
