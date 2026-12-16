import { describe, expect, it, mock } from "bun:test"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { I18nProvider } from "@/lib/i18n"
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
    render(
      <I18nProvider initialLang="en">
        <GameCard
          mode="hiragana"
          gameType="words"
          filter={{ selectedGroups: ["vowels"], minLength: 1, maxLength: 10 }}
          sessionId={1}
          onSessionEvent={mock()}
          reviewQuestions={[reviewQuestion]}
        />
      </I18nProvider>
    )

    await waitFor(() => expect(screen.getByTestId("question-display")).toBeTruthy())
    const input = screen.getByRole("textbox")
    fireEvent.change(input, { target: { value: "aeu" } })

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Check" }))
    })

    const status = await screen.findByRole("status")
    expect(status.className).toContain("result-sheet")
    expect(status.textContent).toContain("Incorrect")
    expect(status.textContent).toContain("aiu")
    expect(status.textContent).toContain("vowels")
    expect(status.textContent).toContain("愛")
    expect(screen.queryByText(/Accuracy:/i)).toBeNull()
  })
})
