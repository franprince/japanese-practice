import { afterEach, describe, expect, it, mock } from "bun:test"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { I18nProvider } from "@/lib/i18n"
import { LiveAnnouncerProvider } from "@/components/ui/live-region"
import type { WordQuestion } from "@/lib/japanese/words"
import { createWordReviewQuestion } from "@/lib/review-deck"
import { GameCard } from "./game-card"

afterEach(() => {
  cleanup()
  localStorage.clear()
})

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

    const analyzerLink = screen.getByRole("link", { name: /Inspect in Analyzer/i })
    expect(analyzerLink.getAttribute("href")).toBe("/analyzer?q=%E6%84%9B&from=words&kanji=%E6%84%9B")
    const jishoLink = screen.getByRole("link", { name: /Jisho/i })
    expect(jishoLink.getAttribute("href")).toBe("https://jisho.org/search/%E6%84%9B")
    expect(jishoLink.getAttribute("target")).toBe("_blank")
  })

  it("invokes onQuestionCorrect when a reviewed word is answered correctly", async () => {
    const onQuestionCorrect = mock()
    render(
      <I18nProvider initialLang="en">
        <LiveAnnouncerProvider>
          <GameCard
            mode="hiragana"
            gameType="words"
            filter={{ selectedGroups: ["vowels"], minLength: 1, maxLength: 10 }}
            sessionId={2}
            onSessionEvent={mock()}
            reviewQuestions={[reviewQuestion]}
            onQuestionCorrect={onQuestionCorrect}
          />
        </LiveAnnouncerProvider>
      </I18nProvider>
    )

    await waitFor(() => expect(screen.getByTestId("question-display")).toBeTruthy())
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "aiu" } })
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Check" }))
    })

    expect(onQuestionCorrect).toHaveBeenCalledTimes(1)
  })

  it("tags English word meaning with lang='en' under ja locale and for saved analyzer words under es/ja", async () => {
    const defaultFilter = { selectedGroups: ["a"], minLength: 1, maxLength: 6 }
    const analyzerWord = createWordReviewQuestion({ kana: "ねこ", kanji: "猫", meaning: "cat" })!

    // 1) Saved analyzer word under Spanish UI locale -> lang="en"
    const { unmount } = render(
      <I18nProvider initialLang="es">
        <GameCard
          mode="hiragana"
          filter={defaultFilter}
          gameType="words"
          sessionId={1}
          onSessionEvent={mock()}
          reviewQuestions={[analyzerWord]}
        />
      </I18nProvider>,
    )
    const inputEs = await screen.findByRole("textbox")
    fireEvent.change(inputEs, { target: { value: "neko" } })
    fireEvent.click(screen.getByRole("button", { name: /Comprobar/i }))
    expect(await screen.findByText("cat")).toHaveAttribute("lang", "en")
    unmount()

    // 2) Wordset fallback word (no meaningLang) under Japanese UI locale -> lang="en"
    const wordsetFallback = {
      word: { kana: "いぬ", romaji: "inu", type: "hiragana" as const, meaning: "dog", groups: ["a"], kanji: "犬" },
      options: null,
    }
    const jaRender = render(
      <I18nProvider initialLang="ja">
        <GameCard
          mode="hiragana"
          filter={defaultFilter}
          gameType="words"
          sessionId={2}
          onSessionEvent={mock()}
          reviewQuestions={[wordsetFallback]}
        />
      </I18nProvider>,
    )
    const inputJa = await screen.findByRole("textbox")
    fireEvent.change(inputJa, { target: { value: "inu" } })
    fireEvent.click(await screen.findByRole("button", { name: /チェック/ }))
    await waitFor(() => {
      expect(screen.getByText("dog")).toHaveAttribute("lang", "en")
    })
    jaRender.unmount()

    // 3) Saved analyzer word under English UI locale -> omits lang (matches UI locale)
    render(
      <I18nProvider initialLang="en">
        <GameCard
          mode="hiragana"
          filter={defaultFilter}
          gameType="words"
          sessionId={3}
          onSessionEvent={mock()}
          reviewQuestions={[analyzerWord]}
        />
      </I18nProvider>,
    )
    const inputEn = await screen.findByRole("textbox")
    fireEvent.change(inputEn, { target: { value: "neko" } })
    fireEvent.click(screen.getByRole("button", { name: /Check/i }))
    expect(await screen.findByText("cat")).not.toHaveAttribute("lang")
  })
})
