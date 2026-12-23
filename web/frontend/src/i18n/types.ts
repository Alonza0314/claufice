// A translation of a source (zh-TW) dictionary: exactly the same keys, any
// strings. A missing or extra key is a type error.
export type Dictionary<Source> = { readonly [K in keyof Source]: string }

// The languages the UI speaks.
export const languages = ['zh-TW', 'en'] as const
export type Lang = (typeof languages)[number]

// What the user chose: a language, or "auto" (follow the browser).
export type LangPref = Lang | 'auto'

// Values put into a message's {placeholders}.
export type MessageParams = Record<string, string | number>
