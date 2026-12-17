"use client"

import { createContext, useContext, useMemo, useState, useEffect, type ReactNode } from "react"
import { DEFAULT_LANG, type Language, type TranslationKey } from "@/lib/i18n/translations"
import es from "@/locales/es.json"
import { useStoredPreference } from "@/hooks/use-stored-preference"

const LANG_STORAGE_KEY = "kana-words-lang"

export type TranslationParams = Record<string, string | number>

interface I18nContextValue {
  lang: Language
  setLang: (lang: Language) => void
  t: (key: TranslationKey, params?: TranslationParams) => string
  isLoading: boolean
}

const I18nContext = createContext<I18nContextValue | null>(null)

const isLanguage = (value: string | null): value is Language => value === "en" || value === "es" || value === "ja"

const translationCache = new Map<Language, Record<string, string>>([[DEFAULT_LANG, es]])

const loadTranslations = async (lang: Language): Promise<Record<string, string>> => {
  switch (lang) {
    case "es":
      return es
    case "ja":
      return (await import("@/locales/ja.json")).default
    case "en":
    default:
      return (await import("@/locales/en.json")).default
  }
}

export function readStoredLanguage(): Language | null {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY)
    return isLanguage(saved) ? saved : null
  } catch {
    return null
  }
}

export function preloadStoredLanguage(): Promise<void> | undefined {
  const lang = readStoredLanguage()
  if (!lang || translationCache.has(lang)) return
  return loadTranslations(lang).then((messages) => { translationCache.set(lang, messages) }, () => {})
}

if (typeof window !== "undefined") void preloadStoredLanguage()

export function seedTranslationCacheForTests(lang: Language, messages: Record<string, string>) {
  translationCache.set(lang, messages)
}

export function resetTranslationCacheForTests() {
  translationCache.clear()
  translationCache.set(DEFAULT_LANG, es)
}

export function I18nProvider({ children, initialLang = DEFAULT_LANG, translationLoader = loadTranslations }: {
  children: ReactNode
  initialLang?: Language
  translationLoader?: typeof loadTranslations
}) {
  const [lang, setLang] = useStoredPreference(LANG_STORAGE_KEY, initialLang, isLanguage)
  const [loaded, setLoaded] = useState<{ lang: Language; messages: Record<string, string> } | null>(null)
  const isDefaultLoader = translationLoader === loadTranslations
  const staticMessages: Record<string, string> | null =
    isDefaultLoader ? (translationCache.get(lang) ?? null) : (lang === DEFAULT_LANG ? es : null)
  const translationsMap = staticMessages ?? (loaded?.lang === lang ? loaded.messages : es)
  const isLoading = staticMessages === null && loaded?.lang !== lang


  useEffect(() => {
    if (staticMessages !== null) return
    let active = true
    translationLoader(lang)
      .then((trans) => {
        if (isDefaultLoader) translationCache.set(lang, trans)
        if (active) setLoaded({ lang, messages: trans })
      })
      .catch((err) => {
        if (!active) return
        console.error("Failed to load translations", err)
        setLoaded({ lang, messages: es })
      })
    return () => { active = false }
  }, [lang, staticMessages, translationLoader, isDefaultLoader])

  useEffect(() => { document.documentElement.lang = lang }, [lang])

  const t = useMemo(() => {
    return (key: TranslationKey, params?: TranslationParams) => {
      const template = translationsMap[key] || es[key as keyof typeof es] || key
      if (!params) return template
      return template.replace(/\{(\w+)\}/g, (match, name: string) =>
        Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match
      )
    }
  }, [translationsMap])

  const value = useMemo<I18nContextValue>(() => ({ lang, setLang, t, isLoading }), [lang, setLang, t, isLoading])

  return <I18nContext value={value}>{children}</I18nContext>
}

export function useOptionalI18n() {
  return useContext(I18nContext)
}

export function useI18n() {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error("useI18n must be used within I18nProvider")
  return ctx
}
