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

      // Pressing "2" outside [data-game-card] (e.g. document.body) is ignored
      ;(document.activeElement as HTMLElement | null)?.blur()
      act(() => {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "2", bubbles: true }))
      })
      expect(card.getAttribute("data-feedback")).toBeNull()
      expect(onSessionEvent).not.toHaveBeenCalled()

      // Pressing "2" while focused inside [data-game-card] selects the second option card
      card.focus()
      expect(document.activeElement).toBe(card)
      act(() => {
        card.dispatchEvent(new KeyboardEvent("keydown", { key: "2", bubbles: true }))
      })
      expect(card.getAttribute("data-feedback")).not.toBeNull()
      expect(onSessionEvent).toHaveBeenCalledTimes(1)

      // Pressing another digit after reveal does nothing
      act(() => {
        card.dispatchEvent(new KeyboardEvent("keydown", { key: "1", bubbles: true }))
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
      // Send the digit from inside the focused card so only disableNext can block it
      const practiceCard = container.querySelector(".ink-card") as HTMLElement
      practiceCard.focus()
      expect(document.activeElement).toBe(practiceCard)
      act(() => {
        practiceCard.dispatchEvent(new KeyboardEvent("keydown", { key: "1", bubbles: true }))
      })
      expect(onSessionEvent).not.toHaveBeenCalled()
      expect(practiceCard.getAttribute("data-feedback")).toBeNull()

      // Control: the same focused key press answers once disableNext is lifted
      rerender(card(false))
      act(() => {
        practiceCard.dispatchEvent(new KeyboardEvent("keydown", { key: "1", bubbles: true }))
      })
      expect(practiceCard.getAttribute("data-feedback")).not.toBeNull()
      expect(onSessionEvent).toHaveBeenCalledTimes(1)
    } finally {
      loadSpy.mockRestore()
    }
  })

  it("announces loading politely and fetch errors assertively via LiveAnnouncerProvider without wrapping Retry in role=alert", async () => {
    const consoleError = spyOn(console, "error").mockImplementation(() => {})
    let attempt = 0
    let rejectFirst: ((err: Error) => void) | undefined
    const loadSpy = spyOn(kanjiLib, "loadKanjiByLevels").mockImplementation(() => {
      attempt += 1
      if (attempt === 1) {
        return new Promise((_, reject) => {
          rejectFirst = reject
        })
      }
      return Promise.resolve(entries)
    })
    try {
      const { container } = render(
        <I18nProvider initialLang="en">
          <LiveAnnouncerProvider>
            <KanjiGameCard
              difficulty="easy"
              sessionId={1}
              onSessionEvent={mock()}
            />
          </LiveAnnouncerProvider>
        </I18nProvider>,
      )

      const inlineLive = () =>
        Array.from(container.querySelectorAll('[role="status"], [role="alert"]')).filter(
          (el) => !el.closest("[data-live-announcer]"),
        )
      const polite = () =>
        Array.from(container.querySelectorAll('[data-live-announcer] [role="status"]')).map((el) => el.textContent)
      const assertive = () =>
        Array.from(container.querySelectorAll('[data-live-announcer] [role="alert"]')).map((el) => el.textContent)

      expect(inlineLive()).toHaveLength(0)
      expect(polite()).toContain("Loading...")

      await act(async () => {
        rejectFirst?.(new Error("kanji fetch failed"))
      })

      const retryButton = await screen.findByRole("button", { name: "Try again" })
      expect(retryButton.closest('[role="alert"]')).toBeNull()
      expect(retryButton.closest('[role="status"]')).toBeNull()
      expect(inlineLive()).toHaveLength(0)
      expect(assertive()).toContain("Could not load this practice. Try again.")

      await act(async () => {
        fireEvent.click(retryButton)
      })
      await waitFor(() => expect(screen.getByTestId("question-display")).toBeTruthy())
    } finally {
      loadSpy.mockRestore()
      consoleError.mockRestore()
    }
  })

  it("shows kana readings as primary answers, meanings as subtext, and JLPT badge in the status header on Hard mode", async () => {
    const hardEntries: KanjiEntry[] = [
      { char: "月", reading: "つき", meaning_en: "moon", meaning_es: "luna", jlpt: "jlpt-n5" },
      { char: "水", reading: "みず", meaning_en: "water", jlpt: "jlpt-n5" },
      { char: "火", reading: "ひ", meaning_en: "fire", meaning_es: "fuego", jlpt: "jlpt-n5" },
    ]
    const loadSpy = spyOn(kanjiLib, "loadKanjiByLevels").mockResolvedValue(hardEntries)
    try {
      const { container } = render(
        <I18nProvider initialLang="es">
          <KanjiGameCard
            difficulty="hard"
            sessionId={1}
            onSessionEvent={mock()}
            reviewQuestions={[hardEntries[0]!]}
          />
        </I18nProvider>
      )

      await waitFor(() => expect(screen.getByTestId("question-display").textContent).toBe("月"))
      // Hard mode hides meanings on option cards before reveal
      expect(screen.queryByText("luna")).toBeNull()
      expect(screen.queryByText("water")).toBeNull()

      const wrongOption = screen.getByRole("button", { name: "みず" })
      await act(async () => {
        fireEvent.click(wrongOption)
      })

      const resultEl = container.querySelector(".result-sheet") as HTMLElement
      expect(resultEl).toBeTruthy()
      // Status header contains both Incorrecto and JLPT N5 on the same row
      const headerRow = resultEl.firstElementChild?.firstElementChild as HTMLElement
      expect(headerRow.textContent).toContain("Incorrecto")
      expect(headerRow.textContent).toContain("JLPT N5")

      // Primary answers are kana readings with lang="ja"
      const expectedReading = resultEl.querySelector("p[lang='ja']:not(.result-user)")
      const userReading = resultEl.querySelector(".result-user[lang='ja']")
      expect(expectedReading?.textContent).toBe("つき")
      expect(userReading?.textContent).toBe("みず")
      expect(userReading?.getAttribute("data-correct")).toBe("false")

      // Meanings appear as secondary muted subtext, with inline EN fallback pill for English-only meaning
      expect(resultEl.textContent).toContain("luna")
      expect(resultEl.querySelector("span[lang='en']")?.textContent).toBe("water")
      expect(resultEl.textContent).toContain("EN")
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

  it("allows answering Question 1 while background N5 prefetch is pending and preserves Question 1 on resolve", async () => {
    let resolvePool!: (value: KanjiEntry[]) => void
    const loadSpy = spyOn(kanjiLib, "loadKanjiByLevels").mockImplementation(
      () => new Promise<KanjiEntry[]>(resolve => { resolvePool = resolve }),
    )
    const onSessionEvent = mock()
    const onQuestionCorrect = mock()
    const initialEasyQuestion = {
      currentKanji: entries[0]!,
      options: [entries[0]!, entries[1]!, entries[3]!],
      candidates: [],
    }
    const { container, unmount } = render(
      <I18nProvider initialLang="en">
        <KanjiGameCard
          difficulty="easy"
          sessionId={1}
          onSessionEvent={onSessionEvent}
          onQuestionCorrect={onQuestionCorrect}
          initialEasyQuestion={initialEasyQuestion}
        />
      </I18nProvider>
    )
    try {
      expect(screen.getByTestId("question-display").textContent).toBe("日")
      expect(loadSpy).toHaveBeenCalledTimes(1)
      expect(loadSpy).toHaveBeenCalledWith(["n5"])

      // Answer Question 1 via digit key (focused inside the card) while N5 prefetch is still pending
      const card = container.querySelector(".ink-card") as HTMLElement
      card.focus()
      act(() => {
        card.dispatchEvent(new KeyboardEvent("keydown", { key: "1", bubbles: true }))
      })
      expect(card.getAttribute("data-feedback")).toBe("correct")
      expect(onQuestionCorrect).toHaveBeenCalledWith(entries[0])
      expect(onSessionEvent).toHaveBeenCalledWith(expect.objectContaining({ type: "answer-submitted", correct: true }))

      // Background prefetch resolves: Question 1 and revealed state must remain intact
      await act(async () => {
        resolvePool(entries)
      })
      expect(screen.getByTestId("question-display").textContent).toBe("日")
      expect(card.getAttribute("data-feedback")).toBe("correct")

      // Clicking Next now advances cleanly to Question 2
      const nextButton = screen.getByRole("button", { name: "Next Kanji" })
      await act(async () => {
        fireEvent.click(nextButton)
      })
      expect(screen.getByTestId("question-display").textContent).not.toBe("日")
      expect(card.getAttribute("data-feedback")).toBeNull()
    } finally {
      unmount()
      loadSpy.mockRestore()
    }
  })

  it("defers Next and Skip until pending background N5 prefetch resolves", async () => {
    let resolvePool!: (value: KanjiEntry[]) => void
    const loadSpy = spyOn(kanjiLib, "loadKanjiByLevels").mockImplementation(
      () => new Promise<KanjiEntry[]>(resolve => { resolvePool = resolve }),
    )
    const onSessionEvent = mock()
    const onQuestionMissed = mock()
    const initialEasyQuestion = {
      currentKanji: entries[0]!,
      options: [entries[0]!, entries[1]!, entries[3]!],
      candidates: [],
    }
    const { unmount } = render(
      <I18nProvider initialLang="en">
        <KanjiGameCard
          difficulty="easy"
          sessionId={1}
          onSessionEvent={onSessionEvent}
          onQuestionMissed={onQuestionMissed}
          initialEasyQuestion={initialEasyQuestion}
        />
      </I18nProvider>
    )
    try {
      expect(screen.getByTestId("question-display").textContent).toBe("日")

      // Skip before background prefetch finishes
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Skip" }))
      })
      expect(onSessionEvent).toHaveBeenCalledWith(expect.objectContaining({ type: "question-skipped" }))
      expect(onQuestionMissed).toHaveBeenCalledWith(entries[0])

      // Once the background pool resolves, it automatically advances to Question 2
      await act(async () => {
        resolvePool(entries)
      })
      await waitFor(() => expect(screen.getByTestId("question-display").textContent).not.toBe("日"))
    } finally {
      unmount()
      loadSpy.mockRestore()
    }
  })

  it("surfaces retryable error on advance when background N5 fetch fails without crashing Question 1", async () => {
    let rejectPool!: (reason?: unknown) => void
    let callCount = 0
    const loadSpy = spyOn(kanjiLib, "loadKanjiByLevels").mockImplementation(() => {
      callCount += 1
      if (callCount === 1) {
        return new Promise<KanjiEntry[]>((_, reject) => { rejectPool = reject })
      }
      return Promise.resolve(entries)
    })
    const consoleErrorSpy = spyOn(console, "error").mockImplementation(() => {})
    const onSessionEvent = mock()
    const initialEasyQuestion = {
      currentKanji: entries[0]!,
      options: [entries[0]!, entries[1]!, entries[3]!],
      candidates: [],
    }
    const { container, unmount } = render(
      <I18nProvider initialLang="en">
        <LiveAnnouncerProvider>
          <KanjiGameCard
            difficulty="easy"
            sessionId={1}
            onSessionEvent={onSessionEvent}
            initialEasyQuestion={initialEasyQuestion}
          />
        </LiveAnnouncerProvider>
      </I18nProvider>
    )
    const assertive = () =>
      Array.from(container.querySelectorAll('[data-live-announcer] [role="alert"]')).map((el) => el.textContent)
    try {
      expect(screen.getByTestId("question-display").textContent).toBe("日")

      // Background fetch fails while user is still on Question 1
      await act(async () => {
        rejectPool(new Error("Network error"))
      })

      // Question 1 must still be visible and answerable without crashing
      expect(screen.queryByRole("button", { name: "Try again" })).toBeNull()
      expect(screen.getByTestId("question-display").textContent).toBe("日")

      const correctOption = screen.getByRole("button", { name: /sun/i })
      await act(async () => {
        fireEvent.click(correctOption)
      })
      expect(container.querySelector(".ink-card")?.getAttribute("data-feedback")).toBe("correct")

      // Advancing now surfaces the standard retryable error and announces assertively
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Next Kanji" }))
      })
      expect(assertive()).toContain("Could not load this practice. Try again.")
      const retryButton = screen.getByRole("button", { name: "Try again" })
      expect(retryButton.closest('[role="alert"]')).toBeNull()

      // Clicking Retry recovers cleanly
      await act(async () => {
        fireEvent.click(retryButton)
      })
      await waitFor(() => expect(screen.getByTestId("question-display")).toBeTruthy())
      expect(screen.queryByRole("button", { name: "Try again" })).toBeNull()
      expect(loadSpy).toHaveBeenCalledTimes(2)
    } finally {
      unmount()
      loadSpy.mockRestore()
      consoleErrorSpy.mockRestore()
    }
  })

  it("surfaces error alert when background N5 fetch fails after a deferred Next", async () => {
    let rejectPool!: (reason?: unknown) => void
    const loadSpy = spyOn(kanjiLib, "loadKanjiByLevels").mockImplementation(
      () => new Promise<KanjiEntry[]>((_, reject) => { rejectPool = reject }),
    )
    const consoleErrorSpy = spyOn(console, "error").mockImplementation(() => {})
    const onSessionEvent = mock()
    const initialEasyQuestion = {
      currentKanji: entries[0]!,
      options: [entries[0]!, entries[1]!, entries[3]!],
      candidates: [],
    }
    const { container, unmount } = render(
      <I18nProvider initialLang="en">
        <LiveAnnouncerProvider>
          <KanjiGameCard
            difficulty="easy"
            sessionId={1}
            onSessionEvent={onSessionEvent}
            initialEasyQuestion={initialEasyQuestion}
          />
        </LiveAnnouncerProvider>
      </I18nProvider>
    )
    const assertive = () =>
      Array.from(container.querySelectorAll('[data-live-announcer] [role="alert"]')).map((el) => el.textContent)
    try {
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: /sun/i }))
      })
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Next Kanji" }))
      })
      expect(screen.queryByRole("button", { name: "Try again" })).toBeNull()

      await act(async () => {
        rejectPool(new Error("Network error"))
      })
      expect(assertive()).toContain("Could not load this practice. Try again.")
      expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy()
    } finally {
      unmount()
      loadSpy.mockRestore()
      consoleErrorSpy.mockRestore()
    }
  })

  it("skips easy-mode background prefetch on medium difficulty", async () => {
    const loadSpy = spyOn(kanjiLib, "loadKanjiByLevels").mockResolvedValue(entries)
    const onSessionEvent = mock()
    const initialEasyQuestion = {
      currentKanji: entries[0]!,
      options: [entries[0]!, entries[1]!, entries[3]!],
      candidates: [],
    }
    const { unmount } = render(
      <I18nProvider initialLang="en">
        <KanjiGameCard
          difficulty="medium"
          sessionId={1}
          onSessionEvent={onSessionEvent}
          initialEasyQuestion={initialEasyQuestion}
        />
      </I18nProvider>
    )
    try {
      await waitFor(() => expect(screen.getByTestId("question-display")).toBeTruthy())
      expect(loadSpy).toHaveBeenCalledTimes(1)
      expect(loadSpy).toHaveBeenCalledWith(["n5", "n4", "n3"])
    } finally {
      unmount()
      loadSpy.mockRestore()
    }
  })

  it("redraws Question 1 from the server candidates at hydration and keeps it when the N5 pool arrives", async () => {
    let resolvePool!: (value: KanjiEntry[]) => void
    const loadSpy = spyOn(kanjiLib, "loadKanjiByLevels").mockImplementation(
      () => new Promise<KanjiEntry[]>(resolve => { resolvePool = resolve }),
    )
    const randomSpy = spyOn(Math, "random").mockReturnValue(0.99)
    const initialEasyQuestion = {
      currentKanji: entries[0]!,
      options: [entries[0]!, entries[1]!, entries[3]!],
      candidates: entries,
    }
    const { unmount } = render(
      <I18nProvider initialLang="en">
        <KanjiGameCard difficulty="easy" sessionId={1} onSessionEvent={mock()} initialEasyQuestion={initialEasyQuestion} />
      </I18nProvider>
    )
    try {
      const rerolled = screen.getByTestId("question-display").textContent
      expect(rerolled).not.toBe("日")
      expect(entries.map(entry => entry.char)).toContain(rerolled!)

      await act(async () => {
        resolvePool([...entries, { char: "木", reading: "き", meaning_en: "tree", meaning_es: "árbol", jlpt: "jlpt-n5" }])
      })
      expect(screen.getByTestId("question-display").textContent).toBe(rerolled)
    } finally {
      unmount()
      randomSpy.mockRestore()
      loadSpy.mockRestore()
    }
  })
})
