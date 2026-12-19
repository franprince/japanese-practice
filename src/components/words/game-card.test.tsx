import { afterEach, describe, expect, it, mock, spyOn } from "bun:test"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { I18nProvider } from "@/lib/i18n"
import { LiveAnnouncerProvider } from "@/components/ui/live-region"
import * as words from "@/lib/japanese/words"
import type { JapaneseWord, WordQuestion } from "@/lib/japanese/words"
import { createWordReviewQuestion } from "@/lib/review-deck-analyzer"
import { clearReviewDeck, saveReviewItem } from "@/lib/review-deck"
import type { InitialWordQuestion } from "@/hooks/use-word-game"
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

const defaultFilter = { selectedGroups: ["vowels"], minLength: 1, maxLength: 10 }

afterEach(() => {
  clearReviewDeck("words")
  localStorage.clear()
})

describe("Words GameCard", () => {
  it("renders feedback via ResultDisplay with details and omits the standalone Accuracy footer", async () => {
    const { container } = render(
      <I18nProvider initialLang="en">
        <LiveAnnouncerProvider>
          <GameCard
            mode="hiragana"
            gameType="words"
            filter={defaultFilter}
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
            filter={defaultFilter}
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

  it("renders Save to review, Inspect in Analyzer, and Open in Jisho in words mode", async () => {
    const vocabWord: JapaneseWord = {
      kana: "ねこ",
      romaji: "neko",
      type: "hiragana",
      groups: ["vowels"],
      meaning: "cat",
      kanji: "猫",
    }
    const getWord = spyOn(words, "getRandomWord").mockResolvedValue(vocabWord)
    try {
      const { container } = render(
        <I18nProvider initialLang="en">
          <LiveAnnouncerProvider>
            <GameCard
              mode="hiragana"
              gameType="words"
              filter={defaultFilter}
              sessionId={10}
              onSessionEvent={mock()}
            />
          </LiveAnnouncerProvider>
        </I18nProvider>
      )

      await waitFor(() => expect(screen.getByTestId("question-display").textContent).toBe("ねこ"))
      fireEvent.change(screen.getByRole("textbox"), { target: { value: "neko" } })
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Check" }))
      })

      const resultSheet = await waitFor(() => {
        const el = container.querySelector(".result-sheet")
        expect(el).not.toBeNull()
        return el!
      })
      expect(screen.getByRole("button", { name: /Save to review/i })).toBeTruthy()
      expect(screen.getByRole("link", { name: /Inspect in Analyzer/i })).toBeTruthy()
      expect(screen.getByRole("link", { name: /Jisho/i })).toBeTruthy()
      expect(resultSheet.querySelector("button[aria-pressed]")).toBeTruthy()
    } finally {
      getWord.mockRestore()
    }
  })

  it("hides vocabulary actions while keeping SpeakButton and feedback in characters mode", async () => {
    const getChar = spyOn(words, "getRandomCharacter").mockResolvedValue({
      kana: "あいう",
      romaji: "aiu",
      type: "hiragana",
      groups: ["vowels"],
    })
    try {
      const { container } = render(
        <I18nProvider initialLang="en">
          <LiveAnnouncerProvider>
            <GameCard
              mode="hiragana"
              gameType="characters"
              filter={defaultFilter}
              sessionId={11}
              onSessionEvent={mock()}
            />
          </LiveAnnouncerProvider>
        </I18nProvider>
      )

      await waitFor(() => expect(screen.getByTestId("question-display").textContent).toBe("あいう"))
      fireEvent.change(screen.getByRole("textbox"), { target: { value: "aiu" } })
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Check" }))
      })

      const resultSheet = await waitFor(() => {
        const el = container.querySelector(".result-sheet")
        expect(el).not.toBeNull()
        return el!
      })
      expect(resultSheet.textContent).toContain("Correct")
      expect(resultSheet.textContent).toContain("aiu")
      expect(screen.queryByRole("button", { name: /Save to review|Remove from review/i })).toBeNull()
      expect(screen.queryByRole("link", { name: /Inspect in Analyzer/i })).toBeNull()
      expect(screen.queryByRole("link", { name: /Jisho/i })).toBeNull()
      expect(resultSheet.querySelector("button")).not.toBeNull()
    } finally {
      getChar.mockRestore()
    }
  })

  it("hides vocabulary actions while keeping SpeakButton and feedback in guess mode", async () => {
    const getChar = spyOn(words, "getRandomCharacter")
      .mockResolvedValueOnce({ kana: "あ", romaji: "a", type: "hiragana", groups: ["vowels"] })
      .mockResolvedValueOnce({ kana: "い", romaji: "i", type: "hiragana", groups: ["vowels"] })
      .mockResolvedValueOnce({ kana: "う", romaji: "u", type: "hiragana", groups: ["vowels"] })
    try {
      const { container } = render(
        <I18nProvider initialLang="en">
          <LiveAnnouncerProvider>
            <GameCard
              mode="hiragana"
              gameType="guess"
              filter={defaultFilter}
              sessionId={12}
              onSessionEvent={mock()}
            />
          </LiveAnnouncerProvider>
        </I18nProvider>
      )

      await waitFor(() => expect(screen.getAllByTestId("guess-option")).toHaveLength(3))
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "a" }))
      })

      const resultSheet = await waitFor(() => {
        const el = container.querySelector(".result-sheet")
        expect(el).not.toBeNull()
        return el!
      })
      expect(resultSheet.textContent).toContain("Correct")
      expect(screen.queryByRole("button", { name: /Save to review|Remove from review/i })).toBeNull()
      expect(screen.queryByRole("link", { name: /Inspect in Analyzer/i })).toBeNull()
      expect(screen.queryByRole("link", { name: /Jisho/i })).toBeNull()
      expect(resultSheet.querySelector("button")).not.toBeNull()
    } finally {
      getChar.mockRestore()
    }
  })

  it("hides vocabulary actions when answering the server-seeded initialQuestion during desktop upgrade to words", async () => {
    const serverWord: JapaneseWord = {
      kana: "こりぴょ",
      romaji: "koripyo",
      type: "hiragana",
      groups: ["vowels"],
    }
    const initialQuestion: InitialWordQuestion = {
      mode: "hiragana",
      gameType: "characters",
      filter: defaultFilter,
      question: { word: serverWord, options: null },
    }
    let resolveChar!: (word: JapaneseWord) => void
    let resolveWord!: (word: JapaneseWord) => void
    const getChar = spyOn(words, "getRandomCharacter").mockImplementation(
      () => new Promise<JapaneseWord>(resolve => { resolveChar = resolve }),
    )
    const getWord = spyOn(words, "getRandomWord").mockImplementation(
      () => new Promise<JapaneseWord>(resolve => { resolveWord = resolve }),
    )
    try {
      const { container, rerender } = render(
        <I18nProvider initialLang="en">
          <LiveAnnouncerProvider>
            <GameCard
              mode="hiragana"
              gameType="characters"
              filter={defaultFilter}
              sessionId={13}
              onSessionEvent={mock()}
              initialQuestion={initialQuestion}
            />
          </LiveAnnouncerProvider>
        </I18nProvider>
      )

      expect(screen.getByTestId("question-display").textContent).toBe("こりぴょ")
      fireEvent.change(screen.getByRole("textbox"), { target: { value: "koripyo" } })

      // Simulate desktop hydration upgrading gameType from characters to words while learner is typing
      rerender(
        <I18nProvider initialLang="en">
          <LiveAnnouncerProvider>
            <GameCard
              mode="hiragana"
              gameType="words"
              filter={defaultFilter}
              sessionId={13}
              onSessionEvent={mock()}
              initialQuestion={initialQuestion}
            />
          </LiveAnnouncerProvider>
        </I18nProvider>
      )

      await waitFor(() => expect(resolveWord).toBeDefined())
      await act(async () => {
        resolveChar?.({ kana: "さく", romaji: "saku", type: "hiragana", groups: ["vowels"] })
        resolveWord({ kana: "ねこ", romaji: "neko", type: "hiragana", groups: ["vowels"], meaning: "cat", kanji: "猫" })
      })

      expect(screen.getByTestId("question-display").textContent).toBe("こりぴょ")
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Check" }))
      })

      const resultSheet = await waitFor(() => {
        const el = container.querySelector(".result-sheet")
        expect(el).not.toBeNull()
        return el!
      })
      expect(resultSheet.textContent).toContain("Correct")
      expect(resultSheet.textContent).toContain("koripyo")
      expect(screen.queryByRole("button", { name: /Save to review|Remove from review/i })).toBeNull()
      expect(screen.queryByRole("link", { name: /Inspect in Analyzer/i })).toBeNull()
      expect(screen.queryByRole("link", { name: /Jisho/i })).toBeNull()
      expect(resultSheet.querySelector("button")).not.toBeNull()
    } finally {
      getChar.mockRestore()
      getWord.mockRestore()
    }
  })

  for (const gameType of ["characters", "guess"] as const) {
    it(`renders Remove from review and Inspect in Analyzer for Review Deck prompts in ${gameType} mode`, async () => {
      saveReviewItem("words", reviewQuestion, "saved")

      const { container } = render(
        <I18nProvider initialLang="en">
          <LiveAnnouncerProvider>
            <GameCard
              mode="hiragana"
              gameType={gameType}
              filter={defaultFilter}
              sessionId={gameType === "characters" ? 14 : 15}
              onSessionEvent={mock()}
              reviewQuestions={[reviewQuestion]}
            />
          </LiveAnnouncerProvider>
        </I18nProvider>
      )

      await waitFor(() => expect(screen.getByTestId("question-display").textContent).toBe("あいう"))
      if (gameType === "guess") {
        await waitFor(() => expect(screen.getAllByTestId("guess-option")).toHaveLength(3))
        await act(async () => {
          fireEvent.click(screen.getByRole("button", { name: "aiu" }))
        })
      } else {
        fireEvent.change(screen.getByRole("textbox"), { target: { value: "aiu" } })
        await act(async () => {
          fireEvent.click(screen.getByRole("button", { name: "Check" }))
        })
      }

      await waitFor(() => {
        expect(container.querySelector(".result-sheet")).not.toBeNull()
      })
      expect(screen.getByRole("button", { name: /Remove from review/i })).toBeTruthy()
      expect(screen.getByRole("link", { name: /Inspect in Analyzer/i })).toBeTruthy()
      expect(screen.getByRole("link", { name: /Jisho/i })).toBeTruthy()
    })
  }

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
