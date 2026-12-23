// Shared words: buttons, generic states, the language switcher.
// zh-TW is the source dictionary: every other language must have the same
// keys (checked by the type in ../en/common.ts).
const common = {
  'common.appName': 'Claude Office',
  'common.cancel': '取消',
  'common.confirm': '確定',
  'common.close': '關閉',
  'common.save': '儲存',
  'common.retry': '重試',
  'common.loading': '讀取中…',
  'common.unknownError': '發生錯誤，請再試一次',

  'common.language': '語言',
  'common.language.auto': '自動（瀏覽器語言）',
  'common.language.zh-TW': '中文',
  'common.language.en': 'English',

  // relative times; {n} is a number
  'common.time.justNow': '剛剛',
} as const

export default common
