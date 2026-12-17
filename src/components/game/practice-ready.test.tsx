import { afterEach, describe, expect, it } from "bun:test"
import { act, waitFor } from "@testing-library/react"
import { renderToString } from "react-dom/server"
import { hydrateRoot, type Root } from "react-dom/client"
import { I18nProvider } from "@/lib/i18n"
import { ThemeProvider } from "@/lib/theme"
import { practiceKey } from "@/lib/practice-preferences"
import en from "@/locales/en.json"
import { PracticePageShell } from "./practice-page-shell"
import { PracticeReady } from "./practice-ready"

afterEach(() => {
  localStorage.clear()
})

describe("PracticeReady", () => {
  const ui = (
    <ThemeProvider>
      <I18nProvider initialLang="en">
        <PracticeReady>
          <div data-testid="hydrated-session">Practice Content</div>
        </PracticeReady>
      </I18nProvider>
    </ThemeProvider>
  )

  it("renders a compact card-level status placeholder on SSR without SiteHeader or main", () => {
    const html = renderToString(ui)
    const container = document.createElement("div")
    container.innerHTML = html

    expect(container.querySelector("header.site-header")).toBeNull()
    expect(container.querySelector("main")).toBeNull()

    const busy = container.querySelector('[aria-busy="true"]')
    expect(busy).not.toBeNull()
    expect(busy?.getAttribute("role")).toBeNull()
    expect(busy?.querySelector('[role="status"][aria-live="polite"]')?.textContent).toBe(en.loading)
    expect(busy?.querySelector('[data-slot="card"]')).not.toBeNull()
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

  it("renders real h1 and page chrome on SSR for PracticePageShell and hydrates with stored settings without errors", async () => {
    localStorage.setItem(practiceKey("dates"), JSON.stringify({
      version: 1,
      playMode: "infinite",
      targetCount: 20,
      mode: "months",
    }))

    const shellUi = (
      <ThemeProvider>
        <I18nProvider initialLang="en">
          <PracticePageShell<"dates", string>
            kind="dates"
            kicker="日付の練習"
            titleKey="datesTitle"
            subtitleKey="datesSubtitle"
            formatConfiguration={(settings, t) => t(settings.mode === "week_days" ? "weekDays" : settings.mode === "months" ? "monthsOnly" : "fullDates")}
            renderSubjectSettings={() => null}
            renderGameCard={(sessionProps, settings) => (
              <div data-testid="hydrated-card" data-mode={settings.mode} data-session-id={sessionProps.sessionId}>
                Active card
              </div>
            )}
          />
        </I18nProvider>
      </ThemeProvider>
    )

    const ssrHtml = renderToString(shellUi)
    const container = document.createElement("div")
    container.innerHTML = ssrHtml

    expect(container.querySelector("header.site-header")).not.toBeNull()
    const main = container.querySelector('main#main-content[tabindex="-1"]')
    expect(main).not.toBeNull()
    expect(main?.getAttribute("role")).toBeNull()
    expect(main?.getAttribute("aria-busy")).toBeNull()
    expect(container.querySelector("h1")?.textContent).toBe(en.datesTitle)
    expect(container.textContent).toContain("日付の練習")
    expect(container.textContent).toContain(en.datesSubtitle)
    expect(container.querySelector('[data-testid="hydrated-card"]')).toBeNull()

    document.body.appendChild(container)
    const errors: unknown[] = []
    let root!: Root
    try {
      await act(async () => {
        root = hydrateRoot(container, shellUi, {
          onRecoverableError: (error) => errors.push(error),
        })
      })

      await waitFor(() => {
        const card = container.querySelector('[data-testid="hydrated-card"]')
        expect(card).not.toBeNull()
        expect(card?.getAttribute("data-mode")).toBe("months")
      })
      expect(errors).toEqual([])
    } finally {
      act(() => root?.unmount())
      container.remove()
    }
  })
})
