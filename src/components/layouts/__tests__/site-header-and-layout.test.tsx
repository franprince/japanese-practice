import { describe, expect, it } from "bun:test"
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime"
import { render, screen, within } from "@testing-library/react"
import { SiteHeader } from "@/components/layouts/site-header"
import { GamePageLayout } from "@/components/layouts/game-page-layout"
import { ThemeSwitcher } from "@/components/theme-switcher"
import { I18nProvider, type Language } from "@/lib/i18n"
import { ThemeProvider } from "@/lib/theme"

function renderWithProviders(ui: React.ReactNode, { lang = "en", pathname = "/words" }: { lang?: Language; pathname?: string } = {}) {
  return render(
    <PathnameContext.Provider value={pathname}>
      <ThemeProvider>
        <I18nProvider initialLang={lang}>{ui}</I18nProvider>
      </ThemeProvider>
    </PathnameContext.Provider>,
  )
}

describe("SiteHeader", () => {
  it("renders Home and all five module links with aria-current on the active route", () => {
    const { unmount } = renderWithProviders(<SiteHeader showModules />, { lang: "en", pathname: "/kanji" })
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/")

    const nav = screen.getByRole("navigation", { name: "Practice modules" })
    const links = within(nav).getAllByRole("link")
    expect(links.map(link => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Romaji", "/words"],
      ["Numbers", "/numbers"],
      ["Kanji", "/kanji"],
      ["Dates", "/dates"],
      ["Analyzer", "/analyzer"],
    ])

    expect(within(nav).getByRole("link", { name: "Kanji" })).toHaveAttribute("aria-current", "page")
    expect(within(nav).getByRole("link", { name: "Romaji" })).not.toHaveAttribute("aria-current")
    unmount()
  })

  it("keeps home header without module links when showModules is false", () => {
    const { unmount } = renderWithProviders(<SiteHeader start={<a href="/">Brand</a>} />, { lang: "en", pathname: "/" })
    expect(screen.getByRole("link", { name: "Brand" })).toBeTruthy()
    expect(screen.queryByRole("navigation", { name: "Practice modules" })).toBeNull()
    unmount()
  })

  it("omits CSS order-* classes and renders Home, module links, ThemeSwitcher, and LanguageSwitcher in DOM order", () => {
    const { container, unmount } = renderWithProviders(<SiteHeader showModules />, { lang: "en", pathname: "/words" })
    const header = container.querySelector("header")!
    const allElements = [header, ...Array.from(header.querySelectorAll("*"))]
    for (const el of allElements) {
      const classAttr = el.getAttribute("class") ?? ""
      expect(classAttr).not.toMatch(/\b(?:[a-z]+:)?order-\d+\b/)
    }

    const homeLink = screen.getByRole("link", { name: "Home" })
    const nav = screen.getByRole("navigation", { name: "Practice modules" })
    const themeBtn = screen.getByRole("button", { name: /Theme:/i })
    const langGroup = screen.getByRole("radiogroup")

    expect(Boolean(homeLink.compareDocumentPosition(nav) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true)
    expect(Boolean(nav.compareDocumentPosition(themeBtn) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true)
    expect(Boolean(themeBtn.compareDocumentPosition(langGroup) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true)
    unmount()
  })
})

describe("ThemeSwitcher", () => {
  for (const [lang, expected] of [
    ["en", "Theme: Notebook"],
    ["es", "Tema: Cuaderno"],
    ["ja", "テーマ: ノート"],
  ] as const) {
    it(`renders localized theme prefix and aria-label for ${lang}`, async () => {
      const { unmount } = renderWithProviders(<ThemeSwitcher />, { lang })
      const button = await screen.findByRole("button", { name: expected })
      expect(button.textContent).toContain(expected)
      expect(button.querySelector("svg")).not.toBeNull()
      unmount()
    })
  }
})

describe("GamePageLayout", () => {
  it("renders both configuration and subtitle stacked when both are provided", () => {
    const { unmount } = renderWithProviders(
      <GamePageLayout
        title="Romaji Practice"
        configuration="Hiragana · Words"
        subtitle="Tip: Press Enter to check."
      >
        <div>Body</div>
      </GamePageLayout>,
      { lang: "en", pathname: "/words" },
    )
    expect(screen.getByText("Hiragana · Words")).toBeTruthy()
    expect(screen.getByText("Tip: Press Enter to check.")).toBeTruthy()
    unmount()
  })
})
