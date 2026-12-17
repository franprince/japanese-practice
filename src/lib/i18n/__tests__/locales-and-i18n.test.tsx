import { afterEach, describe, expect, it } from "bun:test"
import { render, screen, waitFor } from "@testing-library/react"
import en from "@/locales/en.json"
import es from "@/locales/es.json"
import ja from "@/locales/ja.json"
import { I18nProvider, useI18n } from "../i18n"

afterEach(() => localStorage.clear())

const placeholdersOf = (value: string) => [...value.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort()

describe("locale catalog parity", () => {
  const enKeys = Object.keys(en).sort()
  const esKeys = Object.keys(es).sort()
  const jaKeys = Object.keys(ja).sort()

  it("keeps identical keys across en.json, es.json, and ja.json", () => {
    expect(esKeys).toEqual(enKeys)
    expect(jaKeys).toEqual(enKeys)
  })

  it("has non-empty values and matching interpolation placeholders across all locales", () => {
    const enRecord = en as Record<string, string>
    const esRecord = es as Record<string, string>
    const jaRecord = ja as Record<string, string>

    for (const key of enKeys) {
      expect(enRecord[key]?.trim().length).toBeGreaterThan(0)
      expect(esRecord[key]?.trim().length).toBeGreaterThan(0)
      expect(jaRecord[key]?.trim().length).toBeGreaterThan(0)
      expect(placeholdersOf(esRecord[key]!)).toEqual(placeholdersOf(enRecord[key]!))
      expect(placeholdersOf(jaRecord[key]!)).toEqual(placeholdersOf(enRecord[key]!))
    }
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

function InterpolationProbe() {
  const { t, isLoading } = useI18n()
  return (
    <div>
      <output data-testid="loading">{String(isLoading)}</output>
      <output data-testid="strokes">{t("reader.kanji.strokes", { count: 12 })}</output>
      <output data-testid="char">{t("reader.kanji.strokeOrderOf", { char: "読" })}</output>
      <output data-testid="provider">{t("reader.translation.translatedBy", { provider: "DeepL" })}</output>
      <output data-testid="error">{t("reader.translation.error", { message: "quota reached" })}</output>
      <output data-testid="unmatched">{t("reader.kanji.strokes", {})}</output>
    </div>
  )
}

describe("t interpolation", () => {
  it("interpolates named parameters in Spanish and preserves unmatched placeholders", () => {
    render(
      <I18nProvider initialLang="es">
        <InterpolationProbe />
      </I18nProvider>
    )
    expect(screen.getByTestId("strokes")).toHaveTextContent("12 trazos")
    expect(screen.getByTestId("char")).toHaveTextContent("Orden de trazos de 読")
    expect(screen.getByTestId("provider")).toHaveTextContent("Traducido por DeepL")
    expect(screen.getByTestId("error")).toHaveTextContent("No se pudo traducir: quota reached.")
    expect(screen.getByTestId("unmatched")).toHaveTextContent("{count} trazos")
  })

  it("interpolates named parameters in Japanese", async () => {
    render(
      <I18nProvider initialLang="ja">
        <InterpolationProbe />
      </I18nProvider>
    )
    await waitFor(() => expect(screen.getByTestId("loading")).toHaveTextContent("false"))
    expect(screen.getByTestId("strokes")).toHaveTextContent("12画")
    expect(screen.getByTestId("char")).toHaveTextContent("「読」の書き順")
    expect(screen.getByTestId("provider")).toHaveTextContent("DeepLによる翻訳")
  })
})
