import { useSyncExternalStore } from 'react'
import { messages, type MessageKey } from './messages'
import { languages, type Lang, type LangPref, type MessageParams } from './types'

export type { Lang, LangPref, MessageParams } from './types'
export type { MessageKey } from './messages'
export { languages } from './types'

// The UI language: the user's choice (Settings → 語言 / Language) kept in
// localStorage, or by default the browser's language. One store for the
// whole app: `t` works anywhere (status helpers, notifications), and
// components re-render on a change through useI18n().

const storageKey = 'claufice.lang'

// The browser's preferred language we speak: any Chinese → zh-TW, else en.
export function browserLang(): Lang {
  const prefs = typeof navigator === 'undefined'
    ? []
    : (navigator.languages?.length ? navigator.languages : [navigator.language])
  for (const pref of prefs) {
    const tag = (pref || '').toLowerCase()
    if (tag.startsWith('zh')) return 'zh-TW'
    if (tag.startsWith('en')) return 'en'
  }
  return 'en'
}

function readPref(): LangPref {
  try {
    const stored = localStorage.getItem(storageKey)
    if (stored === 'auto' || (languages as readonly string[]).includes(stored ?? '')) return stored as LangPref
  } catch {
    // no storage: follow the browser
  }
  return 'auto'
}

let pref: LangPref = readPref()
let lang: Lang = pref === 'auto' ? browserLang() : pref
const listeners = new Set<() => void>()

function apply() {
  if (typeof document !== 'undefined') document.documentElement.lang = lang === 'zh-TW' ? 'zh-Hant' : 'en'
}
apply()

export function currentLang(): Lang {
  return lang
}

export function currentPref(): LangPref {
  return pref
}

export function setLangPref(next: LangPref): void {
  pref = next
  try {
    localStorage.setItem(storageKey, next)
  } catch {
    // no storage: only for this page
  }
  const resolved = next === 'auto' ? browserLang() : next
  if (resolved !== lang) {
    lang = resolved
    apply()
  }
  listeners.forEach((listener) => listener())
}

// the browser's language changed while on "auto"
if (typeof window !== 'undefined') {
  window.addEventListener('languagechange', () => {
    if (pref === 'auto') setLangPref('auto')
  })
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// "{name}" placeholders; params.count picks "<key>_one" for 1 when the
// language has such a key (English plurals).
export function t(key: MessageKey, params?: MessageParams): string {
  const dict = messages[lang]
  let text: string = dict[key] ?? messages['zh-TW'][key] ?? key
  if (params && params.count === 1) {
    const one = (dict as Record<string, string>)[`${key}_one`]
    if (one) text = one
  }
  if (!params) return text
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match))
}

export interface I18n {
  lang: Lang
  pref: LangPref
  setPref: (next: LangPref) => void
  t: typeof t
}

// useI18n re-renders the component when the language changes. Every
// component that shows text calls it (even if it only calls helpers that
// use `t`), so the whole page follows a change.
export function useI18n(): I18n {
  const snapshot = useSyncExternalStore(subscribe, () => `${pref}|${lang}`, () => `${pref}|${lang}`)
  void snapshot
  return { lang, pref, setPref: setLangPref, t }
}
