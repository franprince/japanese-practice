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
    try {
      const { container } = render(
        <I18nProvider initialLang="en">
          <KanjiGameCard
            difficulty="easy"
            sessionId={1}
            onSessionEvent={onSessionEvent}
            onQuestionMissed={onQuestionMissed}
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
})
