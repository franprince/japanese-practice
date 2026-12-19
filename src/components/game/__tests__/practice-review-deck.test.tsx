import { afterAll, afterEach, beforeAll, describe, expect, it } from "bun:test"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { I18nProvider } from "@/lib/i18n"
import { ThemeProvider } from "@/lib/theme"
import { practiceKey } from "@/lib/practice-preferences"
import { readReviewDeck, saveReviewItem } from "@/lib/review-deck"
import type { KanjiEntry } from "@/types/japanese"
import { PracticePageShell } from "../practice-page-shell"

const happyDOM = (window as unknown as { happyDOM?: { setURL: (url: string) => void; settings: { disableCSSFileLoading: boolean } } }).happyDOM
const initialURL = window.location.href
const initialCSSLoading = happyDOM?.settings.disableCSSFileLoading

beforeAll(() => {
  if (happyDOM) happyDOM.settings.disableCSSFileLoading = true
  happyDOM?.setURL("http://localhost:3000/kanji")
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  window.history.replaceState(null, "", "/kanji")
})

afterAll(() => {
  happyDOM?.setURL(initialURL)
  if (happyDOM) happyDOM.settings.disableCSSFileLoading = initialCSSLoading ?? false
})

const entry = (char: string): KanjiEntry => ({ char, reading: "ひ", meaning_en: "sun" })

function renderKanjiShell() {
  return render(
    <ThemeProvider>
      <I18nProvider initialLang="en">
        <PracticePageShell<"kanji", KanjiEntry>
          kind="kanji"
          kicker="漢字の練習"
          titleKey="kanjiTitle"
          subtitleKey="kanjiSubtitle"
          reviewDeck="kanji"
          formatConfiguration={settings => settings.difficulty}
          renderSubjectSettings={() => null}
          renderGameCard={sessionProps => (
            <div>
              <span data-testid="review-size">{sessionProps.reviewQuestions?.length ?? 0}</span>
              <button
                type="button"
                onClick={() => sessionProps.onSessionEvent({ type: "answer-submitted", sessionId: sessionProps.sessionId, questionId: 1, correct: false })}
              >
                Answer once
              </button>
              <button type="button" onClick={() => sessionProps.onQuestionMissed?.(entry("月"))}>
                Miss 月
              </button>
            </div>
          )}
        />
      </I18nProvider>
    </ThemeProvider>,
  )
}

describe("PracticePageShell review deck", () => {
  it("starts a ?review=1 deck review and returns to the saved play mode on exit", async () => {
    localStorage.setItem(practiceKey("kanji"), JSON.stringify({ version: 1, playMode: "infinite", targetCount: 10, difficulty: "easy" }))
    saveReviewItem("kanji", entry("日"), "saved", 1)
    saveReviewItem("kanji", entry("水"), "missed", 2)
    window.history.replaceState(null, "", "/kanji?review=1")

    await act(async () => { renderKanjiShell() })

    expect(screen.getByText("Reviewing saved & missed items")).toBeTruthy()
    expect(screen.getByTestId("review-size").textContent).toBe("2")
    expect(screen.getByText("2 rounds left")).toBeTruthy()
    expect(window.location.search).toBe("")

    fireEvent.click(screen.getByRole("button", { name: "Back to practice" }))

    expect(screen.getByTestId("review-size").textContent).toBe("0")
    expect(screen.queryByText(/rounds left/)).toBeNull()
  })

  it("asks before a deck review replaces a session in progress", async () => {
    saveReviewItem("kanji", entry("日"), "saved", 1)
    await act(async () => { renderKanjiShell() })

    fireEvent.click(screen.getByRole("button", { name: "Answer once" }))
    const start = screen.getByRole("button", { name: "Review saved & missed" })
    fireEvent.click(start)

    expect(screen.getByTestId("review-size").textContent).toBe("0")
    expect(start.textContent).toBe("End session & review")
    fireEvent.click(start)

    expect(screen.getByTestId("review-size").textContent).toBe("1")
  })

  it("restores focus to Start review button when cancelling inline confirmation", async () => {
    saveReviewItem("kanji", entry("日"), "saved", 1)
    await act(async () => { renderKanjiShell() })

    fireEvent.click(screen.getByRole("button", { name: "Answer once" }))
    const start = screen.getByRole("button", { name: "Review saved & missed" })
    start.focus()
    fireEvent.click(start)

    const cancel = screen.getByRole("button", { name: "Cancel" })
    cancel.focus()
    fireEvent.click(cancel)

    await waitFor(() => {
      expect(document.activeElement === screen.getByRole("button", { name: "Review saved & missed" })).toBe(true)
    })
  })

  it("persists misses into the kanji deck", async () => {
    await act(async () => { renderKanjiShell() })
    fireEvent.click(screen.getByRole("button", { name: "Miss 月" }))
    expect(readReviewDeck("kanji").map(item => [item.key, item.source])).toEqual([["月", "missed"]])
  })

  it("shows singular banner count in English and Spanish, offers Manage, and labels deck review in SessionProgress", async () => {
    saveReviewItem("kanji", entry("日"), "saved", 1)
    await act(async () => { renderKanjiShell() })

    expect(screen.getByText("1 saved or missed item ready to review")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Manage" })).toBeTruthy()
    expect(screen.getByRole("button", { name: "Review saved & missed" })).toBeTruthy()

    fireEvent.click(screen.getByRole("button", { name: "Review saved & missed" }))
    const progress = screen.getByTestId("session-progress")
    expect(progress.textContent).toContain("Reviewing deck")
    expect(progress.textContent).not.toContain("Reviewing missed items")

    cleanup()
    await act(async () => {
      render(
        <ThemeProvider>
          <I18nProvider initialLang="es">
            <PracticePageShell<"kanji", KanjiEntry>
              kind="kanji"
              kicker="漢字の練習"
              titleKey="kanjiTitle"
              subtitleKey="kanjiSubtitle"
              reviewDeck="kanji"
              formatConfiguration={settings => settings.difficulty}
              renderSubjectSettings={() => null}
              renderGameCard={() => <div />}
            />
          </I18nProvider>
        </ThemeProvider>,
      )
    })

    expect(screen.getByText("1 elemento guardado o fallado para repasar")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Gestionar" })).toBeTruthy()
  })
})
