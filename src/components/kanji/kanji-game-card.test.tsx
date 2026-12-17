import { describe, expect, it, mock, spyOn } from "bun:test"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { I18nProvider } from "@/lib/i18n"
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
      const nextButton = screen.getByRole("button", { name: "Next Kanji" })
      expect(card.contains(nextButton)).toBe(true)
      expect(optionsEl.compareDocumentPosition(nextButton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    } finally {
      loadSpy.mockRestore()
    }
  })
})
