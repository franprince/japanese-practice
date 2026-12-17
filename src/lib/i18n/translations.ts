import type en from "@/locales/en.json"

export type Language = "en" | "es" | "ja"

export const DEFAULT_LANG: Language = "es"
export const LANG_STORAGE_KEY = "kana-words-lang"
export const LANG_COOKIE_NAME = LANG_STORAGE_KEY

export const isLanguage = (value: string | null | undefined): value is Language =>
  value === "en" || value === "es" || value === "ja"

export type TranslationKey = keyof typeof en



