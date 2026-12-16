import { describe, expect, it, mock } from "bun:test"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { I18nProvider } from "@/lib/i18n"
import { LiveAnnouncerProvider } from "@/components/ui/live-region"
import type { WordQuestion } from "@/lib/japanese/words"
import { GameCard } from "./game-card"

const reviewQuestion: WordQuestion = {
  word: {
    kana: "あいう",
    romaji: "aiu",
    type: "hiragana",
    groups: ["vowels"],
    meaning: "vowels",
    kanji: "愛",
  },
  options: null,
}

describe("Words GameCard", () => {
  it("renders feedback via ResultDisplay with details and omits the standalone Accuracy footer", async () => {
    const { container } = render(
      <I18nProvider initialLang="en">
        <LiveAnnouncerProvider>
          <GameCard
            mode="hiragana"
            gameType="words"
            filter={{ selectedGroups: ["vowels"], minLength: 1, maxLength: 10 }}
            sessionId={1}
            onSessionEvent={mock()}
            reviewQuestions={[reviewQuestion]}
          />
        </LiveAnnouncerProvider>
      </I18nProvider>
    )

    await waitFor(() => expect(screen.getByTestId("question-display")).toBeTruthy())
    const input = screen.getByRole("textbox")
    fireEvent.change(input, { target: { value: "aeu" } })

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Check" }))
    })

    const resultSheet = await waitFor(() => {
      const el = container.querySelector(".result-sheet")
      expect(el).not.toBeNull()
      return el!
    })
    expect(resultSheet.textContent).toContain("Incorrect")
    expect(resultSheet.textContent).toContain("aiu")
    expect(resultSheet.textContent).toContain("vowels")
    expect(resultSheet.textContent).toContain("愛")
    expect(screen.queryByText(/Accuracy:/i)).toBeNull()
  })
})
