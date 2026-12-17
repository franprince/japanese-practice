import { describe, expect, it, mock, spyOn } from "bun:test"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { I18nProvider } from "@/lib/i18n"
import { LiveAnnouncerProvider } from "@/components/ui/live-region"
import { readReviewDeck, saveReviewItem } from "@/lib/review-deck"
import * as kanjiLib from "@/lib/japanese/kanji"
import type { KanjiEntry } from "@/lib/japanese/kanji"
import { KanjiGameCard } from "./kanji-game-card"

const entries: KanjiEntry[] = [
  { char: "日", reading: "ひ", meaning_en: "sun", meaning_es: "sol", jlpt: "jlpt-n5" },
  { char: "月", reading: "つき", meaning_en: "moon", meaning_es: "luna", jlpt: "jlpt-n5" },
  { char: "火", reading: "ひ", meaning_en: "fire", meaning_es: "fuego", jlpt: "jlpt-n5" },
  { char: "水", reading: "みず", meaning_en: "water", meaning_es: "agua", jlpt: "jlpt-n5" },
]

describe("KanjiGameCard", () => {
  it("renders inside GameCardContainer with feedback border, Skip, and bottom Next Kanji", async () => {
    const loadSpy = spyOn(kanjiLib, "loadKanjiByLevels").mockResolvedValue(entries)
    const onSessionEvent = mock()
    const onQuestionMissed = mock()
    const onQuestionCorrect = mock()
    try {
      const { container } = render(
        <I18nProvider initialLang="en">
          <KanjiGameCard
            difficulty="easy"
            sessionId={1}
            onSessionEvent={onSessionEvent}
            onQuestionMissed={onQuestionMissed}
            onQuestionCorrect={onQuestionCorrect}
            reviewQuestions={[entries[0]!, entries[1]!]}
          />
        </I18nProvider>
      )

      await waitFor(() => expect(screen.getByTestId("question-display")).toBeTruthy())

      const display = screen.getByTestId("question-display")
      expect(display.getAttribute("lang")).toBe("ja")
      expect(display.querySelectorAll(".genko-cell")).toHaveLength(1)

      const card = container.querySelector(".ink-card") as HTMLElement
      expect(card).toBeTruthy()
      expect(card.getAttribute("data-feedback")).toBeNull()

      const optionsEl = container.querySelector("#kanji-options") as HTMLElement
      const skipButton = screen.getByRole("button", { name: "Skip" })
      expect(card.contains(optionsEl)).toBe(true)
      expect(optionsEl.className).toContain("sm:grid-cols-3")
      expect(card.contains(skipButton)).toBe(true)
      expect(optionsEl.compareDocumentPosition(skipButton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

      await act(async () => {
        fireEvent.click(skipButton)
      })
      expect(onSessionEvent).toHaveBeenCalledWith(expect.objectContaining({ type: "question-skipped" }))
      expect(onQuestionMissed).toHaveBeenCalledWith(entries[0])

      await waitFor(() => expect(screen.getByTestId("question-display").textContent).toBe("月"))

      const correctOption = screen.getByRole("button", { name: /moon/i })
      await act(async () => {
        fireEvent.click(correctOption)
      })

      expect(card.getAttribute("data-feedback")).toBe("correct")
      expect(onQuestionCorrect).toHaveBeenCalledWith(entries[1])
      const analyzerLink = screen.getByRole("link", { name: /Inspect in Analyzer/i })
      expect(analyzerLink.getAttribute("href")).toBe("/analyzer?q=%E6%9C%88&kanji=%E6%9C%88&from=kanji")
      const resultEl = container.querySelector(".result-sheet") as HTMLElement
      const nextButton = screen.getByRole("button", { name: "Next Kanji" })
      expect(resultEl).toBeTruthy()
      expect(card.contains(resultEl)).toBe(true)
      expect(card.contains(nextButton)).toBe(true)
      expect(optionsEl.compareDocumentPosition(resultEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(resultEl.compareDocumentPosition(nextButton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    } finally {
      loadSpy.mockRestore()
    }
  })

  it("selects options with keys 1-3 before reveal and advances with Enter after reveal", async () => {
    const loadSpy = spyOn(kanjiLib, "loadKanjiByLevels").mockResolvedValue(entries)
    const onSessionEvent = mock()
    try {
      const { container } = render(
        <I18nProvider initialLang="en">
          <KanjiGameCard
            difficulty="easy"
            sessionId={1}
            onSessionEvent={onSessionEvent}
            reviewQuestions={[entries[0]!, entries[1]!]}
          />
        </I18nProvider>
      )

      await waitFor(() => expect(screen.getByTestId("question-display").textContent).toBe("日"))
      const card = container.querySelector(".ink-card") as HTMLElement

      // Out-of-range digits and modifier keys are ignored
      act(() => {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "0", bubbles: true }))
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "4", bubbles: true }))
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "1", ctrlKey: true, bubbles: true }))
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "2", metaKey: true, bubbles: true }))
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "3", altKey: true, bubbles: true }))
      })
      expect(card.getAttribute("data-feedback")).toBeNull()
      expect(onSessionEvent).not.toHaveBeenCalled()

      // Digits inside a dialog are ignored
      const dialog = document.createElement("div")
      dialog.setAttribute("role", "dialog")
      const dialogChild = document.createElement("div")
      dialog.appendChild(dialogChild)
      document.body.appendChild(dialog)
      try {
        act(() => {
          dialogChild.dispatchEvent(new KeyboardEvent("keydown", { key: "1", bubbles: true }))
        })
        expect(card.getAttribute("data-feedback")).toBeNull()
      } finally {
        dialog.remove()
      }

      // Pressing "2" selects the second option card
      act(() => {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "2", bubbles: true }))
      })
      expect(card.getAttribute("data-feedback")).not.toBeNull()
      expect(onSessionEvent).toHaveBeenCalledTimes(1)

      // Pressing another digit after reveal does nothing
      act(() => {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "1", bubbles: true }))
      })
      expect(onSessionEvent).toHaveBeenCalledTimes(1)

      // Pressing Enter after reveal (from window, even if Next button is unfocused) loads next kanji
      ;(document.activeElement as HTMLElement | null)?.blur()
      act(() => {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
      })
      await waitFor(() => expect(screen.getByTestId("question-display").textContent).toBe("月"))
      expect(card.getAttribute("data-feedback")).toBeNull()
    } finally {
      loadSpy.mockRestore()
    }
  })

  it("ignores digit shortcuts when disableNext is true", async () => {
    const loadSpy = spyOn(kanjiLib, "loadKanjiByLevels").mockResolvedValue(entries)
    const onSessionEvent = mock()
    try {
      const card = (disableNext: boolean) => (
        <I18nProvider initialLang="en">
          <KanjiGameCard
            difficulty="easy"
            sessionId={1}
            disableNext={disableNext}
            onSessionEvent={onSessionEvent}
            reviewQuestions={[entries[0]!]}
          />
        </I18nProvider>
      )
      const { container, rerender } = render(card(false))
      await waitFor(() => expect(screen.getByTestId("question-display").textContent).toBe("日"))

      rerender(card(true))
      act(() => {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "1", bubbles: true }))
      })
      expect(onSessionEvent).not.toHaveBeenCalled()
      expect(container.querySelector(".ink-card")?.getAttribute("data-feedback")).toBeNull()
    } finally {
      loadSpy.mockRestore()
    }
  })

  it("shows an active Remove from review control after answering a saved kanji and removes it on click", async () => {
    const loadSpy = spyOn(kanjiLib, "loadKanjiByLevels").mockResolvedValue(entries)
    saveReviewItem("kanji", entries[0]!, "saved", 1)
    try {
      render(
        <I18nProvider initialLang="en">
          <LiveAnnouncerProvider>
            <KanjiGameCard
              difficulty="easy"
              sessionId={1}
              onSessionEvent={mock()}
              reviewQuestions={[entries[0]!]}
            />
          </LiveAnnouncerProvider>
        </I18nProvider>
      )

      await waitFor(() => expect(screen.getByTestId("question-display").textContent).toBe("日"))
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: /sun/i }))
      })

      const removeBtn = screen.getByRole("button", { name: "Remove from review" })
      expect(removeBtn.getAttribute("aria-pressed")).toBe("true")

      fireEvent.click(removeBtn)
      expect(readReviewDeck("kanji")).toEqual([])
      expect(screen.getByRole("button", { name: "Save to review" }).getAttribute("aria-pressed")).toBe("false")
      expect(screen.getByText("Removed from review")).toBeTruthy()
    } finally {
      loadSpy.mockRestore()
      localStorage.clear()
    }
  })
})
