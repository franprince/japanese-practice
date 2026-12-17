import type en from "@/locales/en.json"

export type Language = "en" | "es" | "ja"

export const DEFAULT_LANG: Language = "es"

export type TranslationKey = keyof typeof en



