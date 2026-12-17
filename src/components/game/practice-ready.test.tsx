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

  it("renders children directly on SSR without aria-busy loading placeholders", () => {
    const html = renderToString(ui)
    const container = document.createElement("div")
    container.innerHTML = html

    expect(container.querySelector("header.site-header")).toBeNull()
    expect(container.querySelector("main")).toBeNull()
    expect(container.querySelector('[aria-busy="true"]')).toBeNull()
    expect(container.querySelector('[data-testid="hydrated-session"]')?.textContent).toBe("Practice Content")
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

      expect(container.querySelector('[data-testid="hydrated-session"]')?.textContent).toBe("Practice Content")
      expect(errors).toEqual([])
    } finally {
      act(() => root?.unmount())
      container.remove()
    }
  })

  const buildShellUi = () => (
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
              <button type="button">Active card</button>
            </div>
          )}
        />
      </I18nProvider>
    </ThemeProvider>
  )

  it("renders real h1, chrome, and interactive card on SSR and hydrates with empty localStorage without errors", async () => {
    const shellUi = buildShellUi()
    const ssrHtml = renderToString(shellUi)
    const container = document.createElement("div")
    container.innerHTML = ssrHtml

    expect(container.querySelector("header.site-header")).not.toBeNull()
    const main = container.querySelector('main#main-content[tabindex="-1"]')
    expect(main).not.toBeNull()
    expect(main?.getAttribute("role")).toBeNull()
    expect(main?.getAttribute("aria-busy")).toBeNull()
    expect(container.querySelector('[aria-busy="true"]')).toBeNull()
    expect(ssrHtml).not.toContain("animate-pulse")
    expect(container.querySelector("h1")?.textContent).toBe(en.datesTitle)
    expect(container.textContent).toContain("日付の練習")
    expect(container.textContent).toContain(en.datesSubtitle)
    expect(container.textContent).toContain(en.weekDays)
    expect(container.querySelector('[data-testid="settings-trigger"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="session-progress"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="hydrated-card"]')?.getAttribute("data-mode")).toBe("week_days")

    document.body.appendChild(container)
    const errors: unknown[] = []
    let root!: Root
    try {
      await act(async () => {
        root = hydrateRoot(container, shellUi, {
          onRecoverableError: (error) => errors.push(error),
        })
      })

      expect(container.querySelector('[data-testid="hydrated-card"]')?.getAttribute("data-mode")).toBe("week_days")
      expect(errors).toEqual([])
    } finally {
      act(() => root?.unmount())
      container.remove()
    }
  })

  it("hydrates PracticePageShell with stored settings without errors and ignores cross-tab storage edits mid-session", async () => {
    localStorage.setItem(practiceKey("dates"), JSON.stringify({
      version: 1,
      playMode: "infinite",
      targetCount: 20,
      mode: "months",
    }))

    const shellUi = buildShellUi()
    const ssrHtml = renderToString(shellUi)
    const container = document.createElement("div")
    container.innerHTML = ssrHtml

    // SSR renders deterministic defaults regardless of localStorage.
    expect(container.querySelector('[data-testid="hydrated-card"]')?.getAttribute("data-mode")).toBe("week_days")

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

      // Another tab changing localStorage mid-session must not overwrite the active session.
      act(() => {
        const next = JSON.stringify({ version: 1, playMode: "session", targetCount: 5, mode: "full" })
        localStorage.setItem(practiceKey("dates"), next)
        window.dispatchEvent(new StorageEvent("storage", { key: practiceKey("dates"), newValue: next }))
      })
      expect(container.querySelector('[data-testid="hydrated-card"]')?.getAttribute("data-mode")).toBe("months")
    } finally {
      act(() => root?.unmount())
      container.remove()
    }
  })
})
