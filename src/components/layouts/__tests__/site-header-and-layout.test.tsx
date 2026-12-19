import { afterEach, describe, expect, it, mock } from "bun:test"
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { SiteHeader } from "@/components/layouts/site-header"
import { GamePageLayout } from "@/components/layouts/game-page-layout"
import { ThemeSwitcher } from "@/components/theme-switcher"
import { I18nProvider, type Language } from "@/lib/i18n"
import { DARK_THEMES, LIGHT_THEMES, THEME_SWATCHES, ThemeProvider } from "@/lib/theme"

afterEach(() => {
  localStorage.clear()
  document.documentElement.removeAttribute("data-theme")
})

function renderWithProviders(ui: React.ReactNode, { lang = "en", pathname = "/words" }: { lang?: Language; pathname?: string } = {}) {
  return render(
    <PathnameContext value={pathname}>
      <ThemeProvider>
        <I18nProvider initialLang={lang}>{ui}</I18nProvider>
      </ThemeProvider>
    </PathnameContext>,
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

  it("preserves 44px minimum touch target height and renders no edge fades when nav does not overflow", async () => {
    const { container, unmount } = renderWithProviders(<SiteHeader showModules />, { lang: "es", pathname: "/words" })
    const nav = screen.getByRole("navigation", { name: "Módulos de práctica" })
    const links = within(nav).getAllByRole("link")

    for (const link of links) {
      expect(link.className).toContain("min-h-11")
    }

    Object.defineProperty(nav, "clientWidth", { configurable: true, value: 360 })
    Object.defineProperty(nav, "scrollWidth", { configurable: true, value: 360 })
    Object.defineProperty(nav, "scrollLeft", { configurable: true, writable: true, value: 0 })
    fireEvent.scroll(nav)

    await waitFor(() => {
      expect(container.querySelector('[data-scroll-fade="left"]')).toBeNull()
      expect(container.querySelector('[data-scroll-fade="right"]')).toBeNull()
    })
    unmount()
  })

  it("renders non-blocking left and right scroll fades based on horizontal scroll position", async () => {
    const { container, unmount } = renderWithProviders(<SiteHeader showModules />, { lang: "es", pathname: "/words" })
    const nav = screen.getByRole("navigation", { name: "Módulos de práctica" })

    Object.defineProperty(nav, "clientWidth", { configurable: true, value: 300 })
    Object.defineProperty(nav, "scrollWidth", { configurable: true, value: 380 })
    Object.defineProperty(nav, "scrollLeft", { configurable: true, writable: true, value: 0 })
    fireEvent.scroll(nav)

    await waitFor(() => {
      expect(container.querySelector('[data-scroll-fade="left"]')).toBeNull()
      const rightFade = container.querySelector('[data-scroll-fade="right"]')
      expect(rightFade).not.toBeNull()
      expect(rightFade?.className).toContain("pointer-events-none")
      expect(rightFade?.getAttribute("aria-hidden")).toBe("true")
    })

    nav.scrollLeft = 40
    fireEvent.scroll(nav)

    await waitFor(() => {
      expect(container.querySelector('[data-scroll-fade="left"]')).not.toBeNull()
      expect(container.querySelector('[data-scroll-fade="right"]')).not.toBeNull()
    })

    nav.scrollLeft = 80
    fireEvent.scroll(nav)

    await waitFor(() => {
      const leftFade = container.querySelector('[data-scroll-fade="left"]')
      expect(leftFade).not.toBeNull()
      expect(leftFade?.className).toContain("pointer-events-none")
      expect(container.querySelector('[data-scroll-fade="right"]')).toBeNull()
    })
    unmount()
  })

  it("centers the active module tab by scrolling only the nav on route change when overflowing", async () => {
    const scrollToMock = mock((_options: ScrollToOptions) => {})
    const windowScrollTo = mock(() => {})
    const originalWindowScrollTo = window.scrollTo
    window.scrollTo = windowScrollTo as typeof window.scrollTo
    const { rerender, unmount } = renderWithProviders(<SiteHeader showModules />, { lang: "es", pathname: "/words" })
    const nav = screen.getByRole("navigation", { name: "Módulos de práctica" })
    Object.defineProperty(nav, "clientWidth", { configurable: true, value: 300 })
    Object.defineProperty(nav, "scrollWidth", { configurable: true, value: 380 })

    const analyzerLink = within(nav).getByRole("link", { name: "Analizador" })
    nav.scrollTo = scrollToMock as typeof nav.scrollTo
    nav.getBoundingClientRect = () => ({ left: 0, width: 300 }) as DOMRect
    analyzerLink.getBoundingClientRect = () => ({ left: 250, width: 60 }) as DOMRect

    rerender(
      <PathnameContext.Provider value="/analyzer">
        <ThemeProvider>
          <I18nProvider initialLang="es">
            <SiteHeader showModules />
          </I18nProvider>
        </ThemeProvider>
      </PathnameContext.Provider>,
    )

    await waitFor(() => {
      expect(scrollToMock).toHaveBeenCalledTimes(1)
    })
    expect(scrollToMock.mock.calls[0]![0].left).toBe(250 - (300 - 60) / 2)
    expect(windowScrollTo).not.toHaveBeenCalled()
    window.scrollTo = originalWindowScrollTo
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
    expect(trigger).not.toHaveAttribute("aria-controls")

    fireEvent.click(trigger)
    expect(trigger).toHaveAttribute("data-state", "open")
    expect(trigger).toHaveAttribute("aria-expanded", "true")
    const panelId = trigger.getAttribute("aria-controls")
    expect(panelId).toBeTruthy()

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
    expect(trigger).not.toHaveAttribute("aria-controls")
    expect(trigger).toHaveAttribute("aria-label", "Theme: Ocean")
    expect(document.documentElement.getAttribute("data-theme")).toBe("ocean")
    expect(localStorage.getItem("theme")).toBe("ocean")
    expect(document.activeElement).toBe(trigger)
    unmount()
  })

  it("closes on Escape and returns focus to the trigger button", async () => {
    const { unmount } = renderWithProviders(<ThemeSwitcher />, { lang: "en" })
    const trigger = await screen.findByRole("button", { name: "Theme: Notebook" })
    expect(trigger).not.toHaveAttribute("aria-controls")

    fireEvent.click(trigger)
    const panelId = trigger.getAttribute("aria-controls")!
    const panel = document.getElementById(panelId)!
    const oceanButton = within(panel).getByRole("button", { name: /Ocean/i })
    oceanButton.focus()
    expect(document.activeElement).toBe(oceanButton)

    fireEvent.keyDown(oceanButton, { key: "Escape" })
    expect(document.getElementById(panelId)).toBeNull()
    expect(trigger).toHaveAttribute("data-state", "closed")
    expect(trigger).not.toHaveAttribute("aria-controls")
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
    expect(trigger).not.toHaveAttribute("aria-controls")

    fireEvent.click(trigger)
    const panelId = trigger.getAttribute("aria-controls")!
    expect(document.getElementById(panelId)).not.toBeNull()

    fireEvent.pointerDown(screen.getByRole("button", { name: "Outside" }))
    expect(document.getElementById(panelId)).toBeNull()
    expect(trigger).toHaveAttribute("data-state", "closed")
    expect(trigger).not.toHaveAttribute("aria-controls")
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
    expect(trigger).not.toHaveAttribute("aria-controls")

    fireEvent.click(trigger)
    const panelId = trigger.getAttribute("aria-controls")!
    const panel = document.getElementById(panelId)!
    const option = within(panel).getByRole("button", { name: /Ocean/i })
    const outsideButton = screen.getByRole("button", { name: "Next control" })

    fireEvent.blur(option, { relatedTarget: outsideButton })
    expect(document.getElementById(panelId)).toBeNull()
    expect(trigger).toHaveAttribute("data-state", "closed")
    expect(trigger).not.toHaveAttribute("aria-controls")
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

    fireEvent.click(trigger)
    const panelId = trigger.getAttribute("aria-controls")!
    const panel = document.getElementById(panelId)!
    const option = within(panel).getByRole("button", { name: /Ocean/i })

    fireEvent.keyDown(option, { key: "a" })
    fireEvent.keyDown(option, { key: "ArrowDown" })
    expect(parentKeyDown).not.toHaveBeenCalled()
    unmount()
  })

  it("renders all light and dark themes in two-column grids with decorative 3-dot swatches matching THEME_SWATCHES", async () => {
    const { unmount } = renderWithProviders(<ThemeSwitcher />, { lang: "en" })
    const trigger = await screen.findByRole("button", { name: "Theme: Notebook" })

    fireEvent.click(trigger)
    const panelId = trigger.getAttribute("aria-controls")!
    const panel = document.getElementById(panelId)!

    expect(panel.className).toContain("w-[344px]")
    expect(panel.className).toContain("sm:w-[376px]")
    expect(panel.className).toContain("max-h-[75dvh]")
    expect(panel.className).toContain("overflow-y-auto")

    const grids = panel.querySelectorAll(".grid.grid-cols-2")
    expect(grids).toHaveLength(2)
    expect(within(grids[0] as HTMLElement).getAllByRole("button")).toHaveLength(LIGHT_THEMES.length)
    expect(within(grids[1] as HTMLElement).getAllByRole("button")).toHaveLength(DARK_THEMES.length)

    const allThemes = [...LIGHT_THEMES, ...DARK_THEMES]
    const options = within(panel).getAllByRole("button")
    expect(options).toHaveLength(allThemes.length)

    const hexToRgb = (hex: string) => {
      const clean = hex.replace("#", "")
      return `rgb(${parseInt(clean.slice(0, 2), 16)}, ${parseInt(clean.slice(2, 4), 16)}, ${parseInt(clean.slice(4, 6), 16)})`
    }

    for (const [index, optionTheme] of allThemes.entries()) {
      const optionButton = options[index]!
      expect(optionButton.className).toContain("min-h-11")

      const swatchCluster = optionButton.querySelector(`[data-theme-swatches="${optionTheme}"]`)
      expect(swatchCluster).not.toBeNull()
      expect(swatchCluster?.getAttribute("aria-hidden")).toBe("true")

      const dots = swatchCluster!.querySelectorAll("span")
      expect(dots).toHaveLength(3)
      const expected = THEME_SWATCHES[optionTheme]
      const expectedColors = [expected.background, expected.card, expected.primary]
      dots.forEach((dot, dotIndex) => {
        const bg = (dot as HTMLElement).style.backgroundColor.toLowerCase()
        const hex = expectedColors[dotIndex]!.toLowerCase()
        expect(bg === hex || bg === hexToRgb(hex)).toBe(true)
      })
    }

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
