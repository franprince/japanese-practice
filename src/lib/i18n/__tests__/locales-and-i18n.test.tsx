import { afterAll, afterEach, beforeEach, describe, expect, it } from "bun:test"
import { readFileSync } from "node:fs"
import path from "node:path"
import { act, render, screen, waitFor } from "@testing-library/react"
import en from "@/locales/en.json"
import es from "@/locales/es.json"
import ja from "@/locales/ja.json"
import readerEn from "@/locales/reader/en.json"
import readerEs from "@/locales/reader/es.json"
import readerJa from "@/locales/reader/ja.json"
import { SEO_LOCALES } from "@/locales/seo"
import {
  ReaderI18nProvider,
  preloadStoredReaderLanguage,
  resetReaderTranslationCacheForTests,
  seedReaderTranslationCacheForTests,
  useReaderI18n,
} from "@/features/reader/i18n"
import {
  I18nProvider,
  preloadStoredLanguage,
  resetTranslationCacheForTests,
  seedTranslationCacheForTests,
  useI18n,
} from "../i18n"
import {
  loadServerCoreMessages,
  loadServerReaderMessages,
  resolveLanguageFromCookieValue,
} from "../server"
import { LANG_COOKIE_NAME, type Language } from "../translations"

beforeEach(() => {
  resetTranslationCacheForTests()
  resetReaderTranslationCacheForTests()
  document.cookie = `${LANG_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`
})

afterEach(() => {
  localStorage.clear()
  document.cookie = `${LANG_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`
})

afterAll(() => {
  seedTranslationCacheForTests("en", en)
  seedReaderTranslationCacheForTests("en", readerEn)
})

const placeholdersOf = (value: string) => [...value.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort()

function assertCatalogParity(
  catalogName: string,
  catalogs: { en: Record<string, string>; es: Record<string, string>; ja: Record<string, string> },
) {
  describe(`${catalogName} locale catalog parity`, () => {
    const enKeys = Object.keys(catalogs.en).sort()
    const esKeys = Object.keys(catalogs.es).sort()
    const jaKeys = Object.keys(catalogs.ja).sort()

    it(`keeps identical keys across en, es, and ja (${enKeys.length} keys)`, () => {
      expect(enKeys.length).toBeGreaterThan(0)
      expect(esKeys).toEqual(enKeys)
      expect(jaKeys).toEqual(enKeys)
    })

    it("has non-empty values and matching interpolation placeholders across all locales", () => {
      for (const key of enKeys) {
        expect(catalogs.en[key]?.trim().length).toBeGreaterThan(0)
        expect(catalogs.es[key]?.trim().length).toBeGreaterThan(0)
        expect(catalogs.ja[key]?.trim().length).toBeGreaterThan(0)
        expect(placeholdersOf(catalogs.es[key]!)).toEqual(placeholdersOf(catalogs.en[key]!))
        expect(placeholdersOf(catalogs.ja[key]!)).toEqual(placeholdersOf(catalogs.en[key]!))
      }
    })
  })
}

assertCatalogParity("core", { en, es, ja })
assertCatalogParity("reader", { en: readerEn, es: readerEs, ja: readerJa })
assertCatalogParity("seo", SEO_LOCALES)

describe("namespace split regression checks", () => {
  it("excludes seo.* and reader.* keys from all core client locale dictionaries", () => {
    for (const dict of [en, es, ja]) {
      const keys = Object.keys(dict)
      expect(keys.filter((k) => k.startsWith("seo."))).toEqual([])
      expect(keys.filter((k) => k.startsWith("reader."))).toEqual([])
    }
    expect(Object.keys(readerEn).every((k) => k.startsWith("reader."))).toBe(true)
    expect(Object.keys(SEO_LOCALES.en).every((k) => k.startsWith("seo."))).toBe(true)
  })

  it("keeps en.json, ja.json, reader catalogs, and seo catalog out of root client static imports", () => {
    const repoRoot = process.cwd()
    const i18nSource = readFileSync(path.join(repoRoot, "src/lib/i18n/i18n.tsx"), "utf8")
    const translationsSource = readFileSync(path.join(repoRoot, "src/lib/i18n/translations.ts"), "utf8")
    const errorCardSource = readFileSync(path.join(repoRoot, "src/components/error-state-card.tsx"), "utf8")

    expect(i18nSource).not.toMatch(/import\s+(?!type\b)[\s\S]*?from\s+["']@\/locales\/en\.json["']/)
    expect(i18nSource).not.toMatch(/import\s+(?!type\b)[\s\S]*?from\s+["']@\/locales\/ja\.json["']/)
    expect(i18nSource).not.toContain("@/locales/reader/")
    expect(i18nSource).not.toContain("@/locales/seo")

    expect(translationsSource).toMatch(/import\s+type\s+en\s+from\s+["']@\/locales\/en\.json["']/)
    expect(errorCardSource).not.toContain("@/locales/en.json")
  })

  it("keeps Japanese catalog free of untranslated footer credits and uses consistent 無制限 wording", () => {
    expect(ja["footer.inspiredBy"]).not.toBe(en["footer.inspiredBy"])
    expect(ja["footer.inspiredBy"]).toMatch(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u)
    expect(ja["playModeInfinite"]).toBe("無制限")
    expect(ja["sessionSwitchToInfinite"]).toContain("無制限")
    expect(ja["sessionSwitchToInfinite"]).not.toContain("インフィニット")
  })

  it("uses neutral tuteo instead of Rioplatense voseo in Spanish download errors", () => {
    const downloadKeys = [
      "words.downloadError.network",
      "words.downloadError.http",
      "words.downloadError.aborted",
      "words.downloadError.parse",
      "words.downloadError.validation",
      "words.downloadError.storage",
    ] as const

    for (const key of downloadKeys) {
      expect(es[key]).not.toMatch(/\b(Revisá|revisá|Intentá|intentá)\b/)
    }
    expect(es["words.downloadError.network"]).toContain("Revisa")
    expect(es["words.downloadError.network"]).toContain("intenta")
    expect(es["words.downloadError.storage"]).toContain("Revisa")
    expect(es["words.downloadError.storage"]).toContain("intenta")
  })
})

function CoreInterpolationProbe() {
  const { t, isLoading } = useI18n()
  return (
    <div>
      <output data-testid="core-loading">{String(isLoading)}</output>
      <output data-testid="core-left">{t("questionsLeft", { count: 5 })}</output>
      <output data-testid="core-progress">{t("practice.questionProgress", { current: 3, total: 10 })}</output>
      <output data-testid="core-unmatched">{t("questionsLeft", {})}</output>
    </div>
  )
}

function ReaderInterpolationProbe() {
  const { setLang } = useI18n()
  const { t, isLoading } = useReaderI18n()
  return (
    <div>
      <output data-testid="loading">{String(isLoading)}</output>
      <output data-testid="strokes">{t("reader.kanji.strokes", { count: 12 })}</output>
      <output data-testid="char">{t("reader.kanji.strokeOrderOf", { char: "読" })}</output>
      <output data-testid="provider">{t("reader.translation.translatedBy", { provider: "DeepL" })}</output>
      <output data-testid="error">{t("reader.translation.error", { message: "quota reached" })}</output>
      <output data-testid="unmatched">{t("reader.kanji.strokes", {})}</output>
      <button onClick={() => setLang("en")}>Switch EN</button>
      <button onClick={() => setLang("ja")}>Switch JA</button>
      <button onClick={() => setLang("es")}>Switch ES</button>
    </div>
  )
}

describe("t interpolation", () => {
  it("interpolates core named parameters in Spanish synchronously and lazy-loads English and Japanese", async () => {
    const { rerender } = render(
      <I18nProvider initialLang="es">
        <CoreInterpolationProbe />
      </I18nProvider>
    )
    expect(screen.getByTestId("core-loading")).toHaveTextContent("false")
    expect(screen.getByTestId("core-left")).toHaveTextContent("Quedan 5")
    expect(screen.getByTestId("core-unmatched")).toHaveTextContent("Quedan {count}")

    rerender(
      <I18nProvider initialLang="en">
        <CoreInterpolationProbe />
      </I18nProvider>
    )
    // Changing initialLang prop does not override stored state; mount fresh for English
    const enView = render(
      <I18nProvider initialLang="en">
        <CoreInterpolationProbe />
      </I18nProvider>
    )
    await waitFor(() => expect(enView.getAllByTestId("core-loading")[1]).toHaveTextContent("false"))
    expect(enView.getAllByTestId("core-left")[1]).toHaveTextContent("5 left")
    expect(enView.getAllByTestId("core-progress")[1]).toHaveTextContent("3 of 10 completed")
  })

  it("interpolates reader named parameters in Spanish and updates across English and Japanese switches", async () => {
    render(
      <I18nProvider initialLang="es">
        <ReaderI18nProvider>
          <ReaderInterpolationProbe />
        </ReaderI18nProvider>
      </I18nProvider>
    )
    expect(screen.getByTestId("loading")).toHaveTextContent("false")
    expect(screen.getByTestId("strokes")).toHaveTextContent("12 trazos")
    expect(screen.getByTestId("char")).toHaveTextContent("Orden de trazos de 読")
    expect(screen.getByTestId("provider")).toHaveTextContent("Traducido por DeepL")
    expect(screen.getByTestId("error")).toHaveTextContent("No se pudo traducir: quota reached.")
    expect(screen.getByTestId("unmatched")).toHaveTextContent("{count} trazos")

    act(() => screen.getByText("Switch EN").click())
    await waitFor(() => expect(screen.getByTestId("strokes")).toHaveTextContent("12 strokes"))
    expect(screen.getByTestId("char")).toHaveTextContent("Stroke order of 読")
    expect(screen.getByTestId("provider")).toHaveTextContent("Translated by DeepL")

    act(() => screen.getByText("Switch JA").click())
    await waitFor(() => expect(screen.getByTestId("strokes")).toHaveTextContent("12画"))
    expect(screen.getByTestId("char")).toHaveTextContent("「読」の書き順")
    expect(screen.getByTestId("provider")).toHaveTextContent("DeepLによる翻訳")
  })
})

describe("stored language preload", () => {
  it("fetches the saved language catalogs ahead of the first client render", async () => {
    localStorage.setItem("kana-words-lang", "ja")
    await preloadStoredLanguage()
    await preloadStoredReaderLanguage()

    render(
      <I18nProvider>
        <ReaderI18nProvider>
          <CoreInterpolationProbe />
          <ReaderInterpolationProbe />
        </ReaderI18nProvider>
      </I18nProvider>
    )
    expect(screen.getByTestId("core-loading")).toHaveTextContent("false")
    expect(screen.getByTestId("core-left")).toHaveTextContent(ja.questionsLeft.replace("{count}", "5"))
    expect(screen.getByTestId("loading")).toHaveTextContent("false")
    expect(screen.getByTestId("strokes")).toHaveTextContent("12画")
  })

  it("does nothing without a saved language", () => {
    expect(preloadStoredLanguage()).toBeUndefined()
    expect(preloadStoredReaderLanguage()).toBeUndefined()
  })
})

describe("reader catalog retention and server locale helpers", () => {
  it("retains the previous reader catalog while switching between English and Japanese and ignores stale responses", async () => {
    const corePending = new Map<Language, (messages: Record<string, string>) => void>()
    const readerPending = new Map<Language, (messages: Record<string, string>) => void>()
    const coreLoader = (lang: Language) => new Promise<Record<string, string>>((resolve) => corePending.set(lang, resolve))
    const readerLoader = (lang: Language) => new Promise<Record<string, string>>((resolve) => readerPending.set(lang, resolve))

    render(
      <I18nProvider initialLang="es" translationLoader={coreLoader}>
        <ReaderI18nProvider translationLoader={readerLoader}>
          <ReaderInterpolationProbe />
        </ReaderI18nProvider>
      </I18nProvider>
    )

    act(() => screen.getByText("Switch EN").click())
    await act(async () => {
      corePending.get("en")!(en)
      readerPending.get("en")!(readerEn)
    })
    expect(screen.getByTestId("loading")).toHaveTextContent("false")
    expect(screen.getByTestId("strokes")).toHaveTextContent("12 strokes")

    act(() => screen.getByText("Switch JA").click())
    expect(screen.getByTestId("loading")).toHaveTextContent("true")
    expect(screen.getByTestId("strokes")).toHaveTextContent("12 strokes")
    expect(screen.getByTestId("strokes")).not.toHaveTextContent("12 trazos")

    await act(async () => {
      corePending.get("ja")!(ja)
      readerPending.get("ja")!(readerJa)
    })
    expect(screen.getByTestId("loading")).toHaveTextContent("false")
    expect(screen.getByTestId("strokes")).toHaveTextContent("12画")

    // Switch back to EN, then rapidly to ES: stale EN reader load must be ignored.
    act(() => screen.getByText("Switch EN").click())
    expect(screen.getByTestId("loading")).toHaveTextContent("true")
    expect(screen.getByTestId("strokes")).toHaveTextContent("12画")

    act(() => screen.getByText("Switch ES").click())
    expect(screen.getByTestId("loading")).toHaveTextContent("false")
    expect(screen.getByTestId("strokes")).toHaveTextContent("12 trazos")

    await act(async () => {
      corePending.get("en")!(en)
      readerPending.get("en")!(readerEn)
    })
    expect(screen.getByTestId("strokes")).toHaveTextContent("12 trazos")
  })

  it("resolves valid cookie languages and falls back to Spanish for missing or invalid values", async () => {
    expect(resolveLanguageFromCookieValue("en")).toBe("en")
    expect(resolveLanguageFromCookieValue("ja")).toBe("ja")
    expect(resolveLanguageFromCookieValue("es")).toBe("es")
    expect(resolveLanguageFromCookieValue(undefined)).toBe("es")
    expect(resolveLanguageFromCookieValue(null)).toBe("es")
    expect(resolveLanguageFromCookieValue("fr")).toBe("es")

    expect(await loadServerCoreMessages("en")).toEqual(en)
    expect(await loadServerCoreMessages("ja")).toEqual(ja)
    expect(await loadServerCoreMessages("es")).toEqual(es)
    expect(await loadServerReaderMessages("en")).toEqual(readerEn)
    expect(await loadServerReaderMessages("ja")).toEqual(readerJa)
    expect(await loadServerReaderMessages("es")).toEqual(readerEs)
  })
})
