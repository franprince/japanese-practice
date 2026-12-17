import { cookies } from "next/headers"
import { DEFAULT_LANG, LANG_COOKIE_NAME, isLanguage, type Language } from "./translations"

export function resolveLanguageFromCookieValue(value: string | null | undefined): Language {
  return isLanguage(value) ? value : DEFAULT_LANG
}

export async function getRequestLanguage(): Promise<Language> {
  const cookieStore = await cookies()
  return resolveLanguageFromCookieValue(cookieStore.get(LANG_COOKIE_NAME)?.value)
}

export async function loadServerCoreMessages(lang: Language): Promise<Record<string, string>> {
  switch (lang) {
    case "en":
      return (await import("@/locales/en.json")).default
    case "ja":
      return (await import("@/locales/ja.json")).default
    case "es":
    default:
      return (await import("@/locales/es.json")).default
  }
}

export async function loadServerReaderMessages(lang: Language): Promise<Record<string, string>> {
  switch (lang) {
    case "en":
      return (await import("@/locales/reader/en.json")).default
    case "ja":
      return (await import("@/locales/reader/ja.json")).default
    case "es":
    default:
      return (await import("@/locales/reader/es.json")).default
  }
}
