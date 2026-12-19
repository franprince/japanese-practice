import { afterEach, describe, expect, it } from "bun:test"
import { fireEvent, render, screen } from "@testing-library/react"
import { I18nProvider } from "@/lib/i18n"
import { LanguagePicker, targetOf, type LanguageChoice } from "../components/LanguagePicker"
import { FALLBACK_LANGUAGES, resetLanguageCacheForTests } from "../lib/languages"

afterEach(() => {
  localStorage.clear()
  resetLanguageCacheForTests()
})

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

  it("allocates zero Intl.DisplayNames instances during ArrowDown, ArrowUp, and hover navigation", () => {
    resetLanguageCacheForTests()
    const OriginalDisplayNames = Intl.DisplayNames
    let allocations = 0
    Reflect.set(
      Intl,
      "DisplayNames",
      new Proxy(OriginalDisplayNames, {
        construct(target, args, newTarget) {
          allocations += 1
          return Reflect.construct(target, args, newTarget)
        },
      })
    )

    try {
      render(
        <I18nProvider initialLang="en">
          <LanguagePicker
            languages={FALLBACK_LANGUAGES}
            detected="ES"
            choice={{ mode: "auto" }}
            onChoice={() => {}}
          />
        </I18nProvider>
      )

      const input = screen.getByRole("combobox", { name: "Other language" })
      fireEvent.focus(input)
      fireEvent.change(input, { target: { value: "a" } })

      const options = screen.getAllByRole("option")
      expect(options.length).toBeGreaterThan(2)

      // Reset counter once the initial language index and dropdown are rendered.
      allocations = 0

      fireEvent.keyDown(input, { key: "ArrowDown" })
      expect(options[1]).toHaveAttribute("aria-selected", "true")

      fireEvent.keyDown(input, { key: "ArrowUp" })
      expect(options[0]).toHaveAttribute("aria-selected", "true")

      fireEvent.mouseEnter(options[2]!)
      expect(options[2]).toHaveAttribute("aria-selected", "true")

      expect(allocations).toBe(0)
    } finally {
      Reflect.set(Intl, "DisplayNames", OriginalDisplayNames)
    }
  })

  it("recomputes the pre-folded index when languages prop updates from fallback to live list", () => {
    const choice: LanguageChoice = { mode: "auto" }
    const { rerender } = render(
      <I18nProvider initialLang="en">
        <LanguagePicker
          languages={FALLBACK_LANGUAGES}
          detected="EN-US"
          choice={choice}
          onChoice={() => {}}
        />
      </I18nProvider>
    )

    const input = screen.getByRole("combobox", { name: "Other language" })
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: "thai" } })
    expect(screen.queryAllByRole("option")).toHaveLength(0)

    const liveLanguages = [...FALLBACK_LANGUAGES, { code: "TH", name: "Thai" }]
    rerender(
      <I18nProvider initialLang="en">
        <LanguagePicker
          languages={liveLanguages}
          detected="EN-US"
          choice={choice}
          onChoice={() => {}}
        />
      </I18nProvider>
    )

    const options = screen.getAllByRole("option")
    expect(options).toHaveLength(1)
    expect(options[0]!.textContent).toContain("Thai")
  })
})
