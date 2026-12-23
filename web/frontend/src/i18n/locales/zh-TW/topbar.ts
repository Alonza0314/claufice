// namespace "topbar": every key starts with "topbar."
// The top bar (components/topbar/TopBar.tsx) and its bell (AttentionBell.tsx).
const topbar = {
  'topbar.home': 'Claude Office 辦公室',
  'topbar.nav': '主要',
  'topbar.office': '辦公室',
  'topbar.former': '離職員工',
  'topbar.quotaFull': '同時上班的人數已達上限',
  'topbar.quotaHint': '同時上班的人數（設定 office.maxActive）',
  'topbar.atWork': '上班中',
  'topbar.hire': '新增員工',
  'topbar.account': '登入的帳號',
  'topbar.logout': '登出',

  'topbar.bell.title': '需要你處理',
  'topbar.bell.count': '需要你處理：{count} 位',
  'topbar.bell.count_one': '需要你處理：{count} 位',
  'topbar.bell.none': '需要你處理：沒有',
  'topbar.bell.empty': '目前沒有人在等你。',
  'topbar.bell.unsupported': '桌面通知需要 https 或 localhost。現在只會在這個分頁裡提醒你。',
  'topbar.bell.denied': '桌面通知被瀏覽器封鎖了。要開啟：點網址列左邊的網站資訊圖示，把「通知」改成「允許」，再重新整理頁面。',
  'topbar.bell.granted': '桌面通知已開啟：分頁在背景或你在別頁時也會提醒你',
  'topbar.bell.offer': '分頁在背景時也想被提醒？開啟桌面通知，有人等你就會跳出來。',
  'topbar.bell.enable': '開啟桌面通知',
  'topbar.bell.skip': '不用了',
} as const

export default topbar
