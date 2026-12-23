// namespace "office": every key starts with "office."
// The office page: overview, seat map, 等你處理, 剛剛發生, the team list
// (phones), the hire dialog, and the permission modes (also used by the
// seat and former pages).
const office = {
  // overview (hero)
  'office.overview': '辦公室概況',
  'office.heroAlt': 'Claude Office：Every session, a teammate.',
  'office.onDutyMeter': '上班中的員工',
  'office.stat.employees': '員工',
  'office.stat.onDuty': '上班中',
  'office.stat.limit': '/ {max} 上限',
  'office.stat.working': '工作中',
  'office.stat.needsYou': '等你處理',
  'office.stat.failed': '含 {count} 個出錯',
  'office.sync.failed': '更新失敗：{error}',
  'office.sync.live': '即時更新',
  'office.sync.every': '每 {seconds} 秒更新',
  'office.loading': '載入中',

  // empty office
  'office.empty.title': '辦公室還空著，聘用第一位隊友吧',
  'office.empty.text': '每位員工都是一個在主機上跑的 claude，有自己的資料夾和終端機。交代工作、看他動手，需要你決定時他會舉手。',
  'office.empty.chips': '每位員工有',
  'office.empty.chipFolder': '~/office/<資料夾>',
  'office.empty.chipStatus': '即時狀態',
  'office.empty.hire': '＋ 新增第一位員工',

  // seat map
  'office.floor.title': '座位',
  'office.floor.meta': '點座位進去，在他的終端機裡交代工作',
  'office.floor.emptyDesk': '空位',
  'office.floor.hire': '新增員工',
  'office.floor.deskLabel': '{name}，{status}：{detail}',
  'office.floor.deskLabelTitle': '{name}（{title}），{status}：{detail}',

  // 等你處理
  'office.waiting.title': '等你處理',
  'office.waiting.none': '目前沒有人在等你',
  'office.waiting.go': '前往處理',

  // 剛剛發生
  'office.activity.title': '剛剛發生',
  'office.activity.count': '最近 {count} 筆',
  'office.activity.none': '還沒有任何動靜。',

  // team list (phones)
  'office.team.title': '員工',
  'office.team.onDutyLimit': '上班中 {active} / {max}',
  'office.team.onDuty': '{onDuty} / {total} 上班中',
  'office.team.memberLabel': '{name}，{status}：{detail}',
  'office.team.hire': '新增員工',

  // hire dialog
  'office.hire.title': '新增員工',
  'office.hire.intro': '每位員工是一個在主機上跑的 claude，在自己的資料夾裡工作。建立後會直接打開他的座位。',
  'office.hire.name': '名字',
  'office.hire.namePlaceholder': '例如：Ada、前端小幫手',
  'office.hire.folder': '資料夾名稱',
  'office.hire.folderHint': '只能用小寫英文、數字、連字號（第一個字不能是連字號，最多 40 字）',
  'office.hire.folderPlaceholder': '<資料夾>',
  'office.hire.permission': '權限',
  'office.hire.limit': '{reason}，才能建立新員工（建立後會直接上班）。',
  'office.hire.creating': '建立中…',
  'office.hire.submit': '建立並開始上班',
  'office.hire.failed': '建立員工失敗',

  // permission modes
  'office.mode.manual': '每次詢問',
  'office.mode.manual.hint': '每個動作都先問你',
  'office.mode.acceptEdits': '自動改檔案',
  'office.mode.acceptEdits.hint': '改檔案不問，跑指令會問',
  'office.mode.plan': '只規劃',
  'office.mode.plan.hint': '只出計畫不動手',
} as const

export default office
