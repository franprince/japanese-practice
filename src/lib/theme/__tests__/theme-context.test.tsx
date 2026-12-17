import { afterEach, describe, expect, it } from "bun:test"
import { act, render, screen } from "@testing-library/react"
import {
  DEFAULT_THEME,
  NOTEBOOK_CJK_FONTS_HREF,
  NOTEBOOK_CJK_FONTS_LINK_ID,
  THEME_STORAGE_KEY,
} from "../constants"
import { ThemeProvider, useTheme, type Theme } from "../theme-context"

function ThemeHarness() {
  const { theme, setTheme } = useTheme()
  return (
    <div>
      <span data-testid="active-theme">{theme}</span>
      <button onClick={() => setTheme("notebook")}>notebook</button>
      <button onClick={() => setTheme("notebook-dark")}>notebook-dark</button>
      <button onClick={() => setTheme("notebook-indigo")}>notebook-indigo</button>
      <button onClick={() => setTheme("daylight")}>daylight</button>
      <button onClick={() => setTheme("midnight")}>midnight</button>
    </div>
  )
}

function getInjectedFontLinks() {
  return document.head.querySelectorAll(`link[rel="stylesheet"][href="${NOTEBOOK_CJK_FONTS_HREF}"]`)
}

afterEach(() => {
  localStorage.clear()
  document.documentElement.setAttribute("data-theme", DEFAULT_THEME)
  for (const link of Array.from(document.head.querySelectorAll(`#${NOTEBOOK_CJK_FONTS_LINK_ID}, link[href="${NOTEBOOK_CJK_FONTS_HREF}"]`))) {
    link.remove()
  }
})

describe("ThemeProvider async CJK font loading", () => {
  it("injects the self-hosted CJK font stylesheet once for the default notebook theme", () => {
    render(
      <ThemeProvider>
        <ThemeHarness />
      </ThemeProvider>,
    )

    expect(screen.getByTestId("active-theme").textContent).toBe("notebook")
    const links = getInjectedFontLinks()
    expect(links).toHaveLength(1)
    expect(links[0]?.id).toBe(NOTEBOOK_CJK_FONTS_LINK_ID)
  })

  it("does not inject the CJK font stylesheet for non-notebook themes", () => {
    for (const theme of ["daylight", "midnight", "sakura", "ocean"] satisfies Theme[]) {
      localStorage.setItem(THEME_STORAGE_KEY, theme)
      const { unmount } = render(
        <ThemeProvider>
          <ThemeHarness />
        </ThemeProvider>,
      )

      expect(screen.getByTestId("active-theme").textContent).toBe(theme)
      expect(getInjectedFontLinks()).toHaveLength(0)
      unmount()
    }
  })

  it("injects the stylesheet when switching to a notebook theme and deduplicates across switches", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "daylight")
    render(
      <ThemeProvider>
        <ThemeHarness />
      </ThemeProvider>,
    )

    expect(getInjectedFontLinks()).toHaveLength(0)

    act(() => {
      screen.getByRole("button", { name: "notebook" }).click()
    })
    expect(getInjectedFontLinks()).toHaveLength(1)

    act(() => {
      screen.getByRole("button", { name: "midnight" }).click()
    })
    expect(getInjectedFontLinks()).toHaveLength(1)

    act(() => {
      screen.getByRole("button", { name: "notebook-dark" }).click()
    })
    expect(getInjectedFontLinks()).toHaveLength(1)

    act(() => {
      screen.getByRole("button", { name: "notebook-indigo" }).click()
    })
    expect(getInjectedFontLinks()).toHaveLength(1)
  })
})
