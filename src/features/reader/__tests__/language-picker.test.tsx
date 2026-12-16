import { afterEach, describe, expect, it } from "bun:test"
import { render, screen } from "@testing-library/react"
import { I18nProvider } from "@/lib/i18n"
import { LanguagePicker, targetOf, type LanguageChoice } from "../components/LanguagePicker"
import { FALLBACK_LANGUAGES } from "../lib/languages"

afterEach(() => localStorage.clear())

describe("targetOf", () => {
  it("defaults auto mode to Spanish when app locale is es and keeps ES regional variants", () => {
    expect(targetOf({ mode: "auto" }, "EN-US", "es")).toBe("ES")
    expect(targetOf({ mode: "auto" }, undefined, "es")).toBe("ES")
    expect(targetOf({ mode: "auto" }, "ES-419", "es")).toBe("ES-419")
  })

  it("defaults auto mode to English when app locale is en and keeps EN regional variants", () => {
    expect(targetOf({ mode: "auto" }, "ES", "en")).toBe("EN-US")
    expect(targetOf({ mode: "auto" }, "EN-GB", "en")).toBe("EN-GB")
  })

  it("preserves explicit user overrides regardless of app locale", () => {
    expect(targetOf({ mode: "en" }, "ES", "es")).toBe("EN-US")
    expect(targetOf({ mode: "custom", lang: "FR" }, "EN-US", "es")).toBe("FR")
    expect(targetOf({ mode: "custom", lang: "DE" }, "ES", "en")).toBe("DE")
  })
})

describe("LanguagePicker", () => {
  it("renders Español* active by default in Spanish mode even when detected is English", () => {
    const choice: LanguageChoice = { mode: "auto" }
    render(
      <I18nProvider initialLang="es">
        <LanguagePicker
          languages={FALLBACK_LANGUAGES}
          detected="EN-US"
          choice={choice}
          onChoice={() => {}}
        />
      </I18nProvider>
    )

    expect(screen.getByRole("group", { name: "Idioma de traducción" })).toBeInTheDocument()
    const spanishBtn = screen.getByRole("button", { name: /Español/ })
    const englishBtn = screen.getByRole("button", { name: "Inglés" })
    expect(spanishBtn).toHaveAttribute("aria-pressed", "true")
    expect(englishBtn).toHaveAttribute("aria-pressed", "false")
  })
})
