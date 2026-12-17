import { afterEach, describe, expect, it, mock } from "bun:test"
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime"
import { fireEvent, render, screen, within } from "@testing-library/react"
import { SiteHeader } from "@/components/layouts/site-header"
import { GamePageLayout } from "@/components/layouts/game-page-layout"
import { ThemeSwitcher } from "@/components/theme-switcher"
import { I18nProvider, type Language } from "@/lib/i18n"
import { ThemeProvider } from "@/lib/theme"

afterEach(() => {
  localStorage.clear()
  document.documentElement.removeAttribute("data-theme")
})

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

  it("opens the panel with Light/Dark sections, selects a theme, and closes", async () => {
    const { unmount } = renderWithProviders(<ThemeSwitcher />, { lang: "en" })
    const trigger = await screen.findByRole("button", { name: "Theme: Notebook" })
    expect(trigger).toHaveAttribute("data-state", "closed")
    expect(trigger).toHaveAttribute("aria-expanded", "false")
    expect(trigger).toHaveAttribute("aria-haspopup", "dialog")
    const panelId = trigger.getAttribute("aria-controls")
    expect(panelId).toBeTruthy()

    fireEvent.click(trigger)
    expect(trigger).toHaveAttribute("data-state", "open")
    expect(trigger).toHaveAttribute("aria-expanded", "true")

    const panel = document.getElementById(panelId!)
    expect(panel).not.toBeNull()
    expect(panel).toHaveAttribute("role", "dialog")
    expect(panel).toHaveAttribute("aria-label", "Theme")
    expect(within(panel!).getByText("Light Themes")).toBeTruthy()
    expect(within(panel!).getByText("Dark Themes")).toBeTruthy()
    const options = within(panel!).getAllByRole("button")
    expect(options).toHaveLength(11)
    expect(options[0]).toHaveAttribute("aria-pressed", "true")
    expect(options[0]?.textContent).toContain("Notebook")
    expect(document.activeElement).toBe(options[0] ?? null)

    fireEvent.click(within(panel!).getByRole("button", { name: /Ocean/i }))
    expect(document.getElementById(panelId!)).toBeNull()
    expect(trigger).toHaveAttribute("data-state", "closed")
    expect(trigger).toHaveAttribute("aria-expanded", "false")
    expect(trigger).toHaveAttribute("aria-label", "Theme: Ocean")
    expect(document.documentElement.getAttribute("data-theme")).toBe("ocean")
    expect(localStorage.getItem("theme")).toBe("ocean")
    expect(document.activeElement).toBe(trigger)
    unmount()
  })

  it("closes on Escape and returns focus to the trigger button", async () => {
    const { unmount } = renderWithProviders(<ThemeSwitcher />, { lang: "en" })
    const trigger = await screen.findByRole("button", { name: "Theme: Notebook" })
    const panelId = trigger.getAttribute("aria-controls")!

    fireEvent.click(trigger)
    const panel = document.getElementById(panelId)!
    const oceanButton = within(panel).getByRole("button", { name: /Ocean/i })
    oceanButton.focus()
    expect(document.activeElement).toBe(oceanButton)

    fireEvent.keyDown(oceanButton, { key: "Escape" })
    expect(document.getElementById(panelId)).toBeNull()
    expect(trigger).toHaveAttribute("data-state", "closed")
    expect(document.activeElement).toBe(trigger)
    unmount()
  })

  it("closes on outside pointer click", async () => {
    const { unmount } = renderWithProviders(
      <div>
        <ThemeSwitcher />
        <button type="button">Outside</button>
      </div>,
      { lang: "en" },
    )
    const trigger = await screen.findByRole("button", { name: "Theme: Notebook" })
    const panelId = trigger.getAttribute("aria-controls")!

    fireEvent.click(trigger)
    expect(document.getElementById(panelId)).not.toBeNull()

    fireEvent.pointerDown(screen.getByRole("button", { name: "Outside" }))
    expect(document.getElementById(panelId)).toBeNull()
    expect(trigger).toHaveAttribute("data-state", "closed")
    unmount()
  })

  it("closes when focus leaves the menu container", async () => {
    const { unmount } = renderWithProviders(
      <div>
        <ThemeSwitcher />
        <button type="button">Next control</button>
      </div>,
      { lang: "en" },
    )
    const trigger = await screen.findByRole("button", { name: "Theme: Notebook" })
    const panelId = trigger.getAttribute("aria-controls")!

    fireEvent.click(trigger)
    const panel = document.getElementById(panelId)!
    const option = within(panel).getByRole("button", { name: /Ocean/i })
    const outsideButton = screen.getByRole("button", { name: "Next control" })

    fireEvent.blur(option, { relatedTarget: outsideButton })
    expect(document.getElementById(panelId)).toBeNull()
    expect(trigger).toHaveAttribute("data-state", "closed")
    unmount()
  })

  it("stops keyboard event propagation inside the open menu panel", async () => {
    const parentKeyDown = mock(() => {})
    const { unmount } = renderWithProviders(
      <div onKeyDown={parentKeyDown}>
        <ThemeSwitcher />
      </div>,
      { lang: "en" },
    )
    const trigger = await screen.findByRole("button", { name: "Theme: Notebook" })
    const panelId = trigger.getAttribute("aria-controls")!

    fireEvent.click(trigger)
    const panel = document.getElementById(panelId)!
    const option = within(panel).getByRole("button", { name: /Ocean/i })

    fireEvent.keyDown(option, { key: "a" })
    fireEvent.keyDown(option, { key: "ArrowDown" })
    expect(parentKeyDown).not.toHaveBeenCalled()
    unmount()
  })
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
