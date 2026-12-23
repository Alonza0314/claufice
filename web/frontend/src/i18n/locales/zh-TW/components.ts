// namespace "components": every key starts with "components."
// Other shared components: modal, toasts, pager.
const components = {
  'components.closeMessage': '關閉訊息',
  'components.closeError': '關閉錯誤訊息',

  'components.pager.range': '第 {from}–{to} 筆，共 {total} 筆',
  'components.pager.prev': '‹ 上一頁',
  'components.pager.next': '下一頁 ›',
  'components.pager.page': '第 {page} / {pages} 頁',
} as const

export default components
