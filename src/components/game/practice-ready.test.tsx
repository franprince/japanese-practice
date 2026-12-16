import { afterEach, describe, expect, it } from "bun:test"
import { act, waitFor } from "@testing-library/react"
import { renderToString } from "react-dom/server"
import { hydrateRoot, type Root } from "react-dom/client"
import { I18nProvider } from "@/lib/i18n"
import { ThemeProvider } from "@/lib/theme"
import { PracticeReady } from "./practice-ready"

afterEach(() => {
  localStorage.clear()
})

describe("PracticeReady", () => {
  const ui = (
    <ThemeProvider>
      <I18nProvider initialLang="en">
        <PracticeReady>
          <main data-testid="hydrated-session">Practice Content</main>
        </PracticeReady>
      </I18nProvider>
    </ThemeProvider>
  )

  it("renders SiteHeader and a max-w-[60rem] status skeleton on SSR before hydration", () => {
    const html = renderToString(ui)
    const container = document.createElement("div")
    container.innerHTML = html

    const header = container.querySelector("header.site-header")
    expect(header).not.toBeNull()
    const homeLink = header?.querySelector('a[href="/"]')
    expect(homeLink).not.toBeNull()

    const main = container.querySelector("main")
    expect(main).not.toBeNull()
    expect(main?.getAttribute("role")).toBeNull()
    expect(main?.querySelector('[role="status"]')).not.toBeNull()
    expect(main?.querySelector(".max-w-\\[60rem\\]")).not.toBeNull()
    expect(main?.querySelector(".notebook-panel")).not.toBeNull()
    expect(main?.querySelector('[data-slot="card"]')).not.toBeNull()

    expect(container.querySelector('[data-testid="hydrated-session"]')).toBeNull()
  })

  it("hydrates cleanly to children without recoverable hydration errors", async () => {
    const container = document.createElement("div")
    container.innerHTML = renderToString(ui)
    document.body.appendChild(container)

    const errors: unknown[] = []
    let root!: Root
    try {
      await act(async () => {
        root = hydrateRoot(container, ui, {
          onRecoverableError: (error) => errors.push(error),
        })
      })

      await waitFor(() => {
        expect(container.querySelector('[data-testid="hydrated-session"]')?.textContent).toBe("Practice Content")
      })
      expect(errors).toEqual([])
    } finally {
      act(() => root?.unmount())
      container.remove()
    }
  })
})
