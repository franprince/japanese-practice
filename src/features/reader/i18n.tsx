"use client"

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { DEFAULT_LANG, readStoredLanguage, useI18n, type Language, type TranslationParams } from "@/lib/i18n"
import readerEs from "@/locales/reader/es.json"
import type readerEn from "@/locales/reader/en.json"

export type ReaderTranslationKey = keyof typeof readerEn

interface ReaderI18nContextValue {
  lang: Language
  t: (key: ReaderTranslationKey, params?: TranslationParams) => string
  isLoading: boolean
}

const ReaderI18nContext = createContext<ReaderI18nContextValue | null>(null)

const readerTranslationCache = new Map<Language, Record<string, string>>([[DEFAULT_LANG, readerEs]])

export const loadReaderTranslations = async (lang: Language): Promise<Record<string, string>> => {
  switch (lang) {
    case "es":
      return readerEs
    case "ja":
      return (await import("@/locales/reader/ja.json")).default
    case "en":
    default:
      return (await import("@/locales/reader/en.json")).default
  }
}

export function preloadStoredReaderLanguage(): Promise<void> | undefined {
  const lang = readStoredLanguage()
  if (!lang || readerTranslationCache.has(lang)) return
  return loadReaderTranslations(lang).then((messages) => { readerTranslationCache.set(lang, messages) }, () => {})
}

if (typeof window !== "undefined") void preloadStoredReaderLanguage()

export function seedReaderTranslationCacheForTests(lang: Language, messages: Record<string, string>) {
  readerTranslationCache.set(lang, messages)
}

export function resetReaderTranslationCacheForTests() {
  readerTranslationCache.clear()
  readerTranslationCache.set(DEFAULT_LANG, readerEs)
}

function interpolate(template: string, params?: TranslationParams): string {
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match
  )
}

function useReaderTranslationsState(
  lang: Language,
  loader: typeof loadReaderTranslations = loadReaderTranslations,
  enabled = true,
  initialLang?: Language,
  initialMessages?: Record<string, string>,
): ReaderI18nContextValue {
  const isDefaultLoader = loader === loadReaderTranslations
  const seedLang = initialLang ?? lang

  if (initialMessages && isDefaultLoader && !readerTranslationCache.has(seedLang)) {
    readerTranslationCache.set(seedLang, initialMessages)
  }

  const staticMessages: Record<string, string> | null = !enabled
    ? readerEs
    : isDefaultLoader
      ? (readerTranslationCache.get(lang) ?? (lang === seedLang && initialMessages ? initialMessages : null))
      : lang === DEFAULT_LANG
        ? readerEs
        : lang === seedLang && initialMessages
          ? initialMessages
          : null

  const [activeCatalog, setActiveCatalog] = useState<{ lang: Language; messages: Record<string, string> }>(() => ({
    lang: staticMessages !== null ? lang : DEFAULT_LANG,
    messages: staticMessages ?? readerEs,
  }))

  if (enabled && staticMessages !== null && (activeCatalog.lang !== lang || activeCatalog.messages !== staticMessages)) {
    setActiveCatalog({ lang, messages: staticMessages })
  }

  const messages = staticMessages ?? activeCatalog.messages
  const isLoading = enabled && staticMessages === null && activeCatalog.lang !== lang

  useEffect(() => {
    if (!enabled || staticMessages !== null || activeCatalog.lang === lang) return
    let active = true
    loader(lang)
      .then((trans) => {
        if (isDefaultLoader) readerTranslationCache.set(lang, trans)
        if (active) setActiveCatalog({ lang, messages: trans })
      })
      .catch((err) => {
        if (!active) return
        console.error("Failed to load reader translations", err)
        setActiveCatalog({ lang, messages: readerEs })
      })
    return () => { active = false }
  }, [enabled, lang, staticMessages, activeCatalog.lang, loader, isDefaultLoader])

  const t = useMemo(() => {
    return (key: ReaderTranslationKey, params?: TranslationParams) => {
      const template = messages[key] || readerEs[key as keyof typeof readerEs] || key
      return interpolate(template, params)
    }
  }, [messages])

  return useMemo(() => ({ lang, t, isLoading }), [lang, t, isLoading])
}

export function ReaderI18nProvider({
  children,
  initialLang,
  initialMessages,
  translationLoader = loadReaderTranslations,
}: {
  children: ReactNode
  initialLang?: Language
  initialMessages?: Record<string, string>
  translationLoader?: typeof loadReaderTranslations
}) {
  const { lang } = useI18n()
  const value = useReaderTranslationsState(lang, translationLoader, true, initialLang, initialMessages)
  return <ReaderI18nContext value={value}>{children}</ReaderI18nContext>
}

export function useReaderI18n(): ReaderI18nContextValue {
  const ctx = useContext(ReaderI18nContext)
  const { lang } = useI18n()
  const fallback = useReaderTranslationsState(lang, loadReaderTranslations, ctx === null)
  return ctx ?? fallback
}
