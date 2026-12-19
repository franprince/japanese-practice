import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "bun:test"
import { NUMBERS_SHUFFLE_STORAGE_KEY, useNumberGame } from "../use-number-game"
import { useSessionProgress } from "../use-session-progress"

describe("Number answer syntax", () => {
    beforeEach(() => {
        localStorage.removeItem(NUMBERS_SHUFFLE_STORAGE_KEY)
    })

    afterEach(() => {
        localStorage.removeItem(NUMBERS_SHUFFLE_STORAGE_KEY)
    })

    it("records consecutive digits as a missed answer without awarding points", () => {
        const questions = [2]
        const { result } = renderHook(() => {
            const session = useSessionProgress<number>()
            const game = useNumberGame({
                difficulty: "easy", mode: "arabicToKanji", reviewQuestions: questions,
                sessionId: session.sessionId, onSessionEvent: session.handleSessionEvent,
                onQuestionMissed: session.onQuestionMissed,
            })
            return { session, game }
        })
        act(() => { result.current.game.handleKeyPress("一"); result.current.game.handleKeyPress("二") })
        act(() => result.current.game.handleSubmit())
        expect(result.current.game).toMatchObject({ userAnswer: "一二", showResult: true, isCorrect: false })
        expect(result.current.session).toMatchObject({ score: 0, correctCount: 0, answeredCount: 1 })
        expect(result.current.session.sessionSummaryProps.missedCount).toBe(1)
    })

    it.each([
        [10, "easy" as const, ["一", "十"], "十"],
        [10000, "expert" as const, ["万"], "一万"],
    ])("rejects ungrammatical kanji for %i and shows canonical expected answer %s", (target, difficulty, keys, expected) => {
        const questions = [target]
        const { result } = renderHook(() => {
            const session = useSessionProgress<number>()
            const game = useNumberGame({
                difficulty, mode: "arabicToKanji", reviewQuestions: questions,
                sessionId: session.sessionId, onSessionEvent: session.handleSessionEvent,
                onQuestionMissed: session.onQuestionMissed,
            })
            return { session, game }
        })
        act(() => {
            for (const key of keys) result.current.game.handleKeyPress(key)
        })
        act(() => result.current.game.handleSubmit())
        expect(result.current.game).toMatchObject({
            userAnswer: keys.join(""),
            showResult: true,
            isCorrect: false,
            correctAnswerDisplay: expected,
        })
        expect(result.current.session).toMatchObject({ score: 0, correctCount: 0, answeredCount: 1 })
    })

    it("accepts physical keyboard digits 0-9 in kanjiToArabic mode only when focused inside [data-game-card] and completes a round", () => {
        const questions = [42]
        const { result } = renderHook(() => {
            const session = useSessionProgress<number>()
            const game = useNumberGame({
                difficulty: "medium", mode: "kanjiToArabic", reviewQuestions: questions,
                sessionId: session.sessionId, onSessionEvent: session.handleSessionEvent,
                onQuestionMissed: session.onQuestionMissed,
            })
            return { session, game }
        })

        // Digits outside [data-game-card] (e.g. document.body) are ignored
        ;(document.activeElement as HTMLElement | null)?.blur()
        act(() => {
            window.dispatchEvent(new KeyboardEvent("keydown", { key: "4", bubbles: true }))
        })
        expect(result.current.game.userAnswer).toBe("")

        const card = document.createElement("div")
        card.setAttribute("data-game-card", "")
        card.tabIndex = -1
        const dialog = document.createElement("div")
        dialog.setAttribute("role", "dialog")
        const dialogBtn = document.createElement("button")
        dialog.appendChild(dialogBtn)
        const textInput = document.createElement("input")
        card.appendChild(textInput)
        document.body.append(card, dialog)
        try {
            card.focus()
            act(() => {
                card.dispatchEvent(new KeyboardEvent("keydown", { key: "4", bubbles: true }))
                card.dispatchEvent(new KeyboardEvent("keydown", { key: "9", bubbles: true }))
                card.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", bubbles: true }))
                card.dispatchEvent(new KeyboardEvent("keydown", { key: "2", bubbles: true }))
            })
            expect(result.current.game.userAnswer).toBe("42")

            // Modifier keys are ignored
            act(() => {
                card.dispatchEvent(new KeyboardEvent("keydown", { key: "5", ctrlKey: true, bubbles: true }))
                card.dispatchEvent(new KeyboardEvent("keydown", { key: "6", metaKey: true, bubbles: true }))
                card.dispatchEvent(new KeyboardEvent("keydown", { key: "7", altKey: true, bubbles: true }))
            })
            expect(result.current.game.userAnswer).toBe("42")

            // Digits inside a dialog or text input are ignored
            dialogBtn.focus()
            act(() => {
                dialogBtn.dispatchEvent(new KeyboardEvent("keydown", { key: "3", bubbles: true }))
            })
            textInput.focus()
            act(() => {
                textInput.dispatchEvent(new KeyboardEvent("keydown", { key: "8", bubbles: true }))
            })
            expect(result.current.game.userAnswer).toBe("42")

            // Enter submits, and digits are ignored while showResult is true
            card.focus()
            act(() => { card.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })) })
            expect(result.current.game).toMatchObject({ showResult: true, isCorrect: true })
            act(() => { card.dispatchEvent(new KeyboardEvent("keydown", { key: "1", bubbles: true })) })
            expect(result.current.game.userAnswer).toBe("42")
        } finally {
            card.remove()
            dialog.remove()
        }
    })

    it("ignores physical keyboard digits in arabicToKanji mode and when disableNext is true", () => {
        const { result } = renderHook(
            ({ mode, disableNext }: { mode: "arabicToKanji" | "kanjiToArabic"; disableNext?: boolean }) =>
                useNumberGame({ difficulty: "easy", mode, disableNext, reviewQuestions: [7], sessionId: 1, onSessionEvent: () => {} }),
            { initialProps: { mode: "arabicToKanji" as "arabicToKanji" | "kanjiToArabic", disableNext: false } }
        )
        act(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "7", bubbles: true })) })
        expect(result.current.userAnswer).toBe("")

        const { result: disabledResult } = renderHook(() =>
            useNumberGame({ difficulty: "easy", mode: "kanjiToArabic", disableNext: true, reviewQuestions: [7], sessionId: 1, onSessionEvent: () => {} })
        )
        act(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "7", bubbles: true })) })
        expect(disabledResult.current.userAnswer).toBe("")
    })

    it("toggles shuffleNumbers in arabicToKanji mode without resetting the current question and persists across reloads", () => {
        const { result, unmount } = renderHook(() =>
            useNumberGame({ difficulty: "medium", mode: "arabicToKanji", reviewQuestions: [25], sessionId: 1, onSessionEvent: () => {} })
        )
        expect(result.current.shuffleNumbers).toBe(true)
        const questionBefore = result.current.currentNumber
        act(() => result.current.handleKeyPress("二"))
        act(() => result.current.setShuffleNumbers(false))
        expect(result.current.shuffleNumbers).toBe(false)
        expect(localStorage.getItem(NUMBERS_SHUFFLE_STORAGE_KEY)).toBe("false")
        expect(result.current.currentNumber).toBe(questionBefore)
        expect(result.current.userAnswer).toBe("二")

        unmount()

        const { result: reloaded } = renderHook(() =>
            useNumberGame({ difficulty: "medium", mode: "arabicToKanji", reviewQuestions: [25], sessionId: 1, onSessionEvent: () => {} })
        )
        expect(reloaded.current.shuffleNumbers).toBe(false)
    })

    it("falls back to shuffled when stored shuffle preference is invalid", () => {
        localStorage.setItem(NUMBERS_SHUFFLE_STORAGE_KEY, "invalid")
        const { result } = renderHook(() =>
            useNumberGame({ difficulty: "easy", mode: "arabicToKanji", reviewQuestions: [6], sessionId: 1, onSessionEvent: () => {} })
        )
        expect(result.current.shuffleNumbers).toBe(true)
    })

    it.each([
        [300, "さんびゃく", "sanbyaku"],
        [600, "ろっぴゃく", "roppyaku"],
        [800, "はっぴゃく", "happyaku"],
        [3000, "さんぜん", "sanzen"],
        [8000, "はっせん", "hassen"],
    ])("derives hiragana reading and romaji for %i", (value, expectedReading, expectedRomaji) => {
        const { result } = renderHook(() =>
            useNumberGame({ difficulty: "expert", mode: "arabicToKanji", reviewQuestions: [value], sessionId: 1, onSessionEvent: () => {} })
        )
        expect(result.current.correctAnswerHiragana).toBe(expectedReading)
        expect(result.current.correctAnswerRomaji).toBe(expectedRomaji)
    })

    it("derives accurate romaji and hiragana readings for irregular and compound numbers", () => {
        const { result } = renderHook(() =>
            useNumberGame({ difficulty: "expert", mode: "arabicToKanji", reviewQuestions: [38600, 300], sessionId: 1, onSessionEvent: () => {} })
        )
        expect(result.current.correctAnswerKanji).toBe("三万八千六百")
        expect(result.current.correctAnswerRomaji).toBe("sanman hassen roppyaku")
        expect(result.current.correctAnswerHiragana).toBe("さんまん はっせん ろっぴゃく")

        act(() => result.current.handleSkip())
        expect(result.current.correctAnswerKanji).toBe("三百")
        expect(result.current.correctAnswerRomaji).toBe("sanbyaku")
        expect(result.current.correctAnswerHiragana).toBe("さんびゃく")
    })

    it.each([
        [undefined, "es-ES"],
        ["es" as const, "es-ES"],
        ["en" as const, "en-US"],
        ["ja" as const, "ja-JP"],
    ])("formats prompts and answers with locale %s -> %s while parsing raw digits", (lang, locale) => {
        const value = 38600
        const expected = value.toLocaleString(locale)

        const { result: arabicToKanji } = renderHook(() =>
            useNumberGame({ difficulty: "expert", mode: "arabicToKanji", lang, reviewQuestions: [value], sessionId: 1, onSessionEvent: () => {} })
        )
        expect(arabicToKanji.current.questionText).toBe(expected)

        const { result: kanjiToArabic } = renderHook(() =>
            useNumberGame({ difficulty: "expert", mode: "kanjiToArabic", lang, reviewQuestions: [value], sessionId: 1, onSessionEvent: () => {} })
        )
        expect(kanjiToArabic.current.correctAnswerDisplay).toBe(expected)

        act(() => {
            for (const digit of String(value)) {
                kanjiToArabic.current.handleKeyPress(digit)
            }
        })
        act(() => kanjiToArabic.current.handleSubmit())
        expect(kanjiToArabic.current).toMatchObject({ showResult: true, isCorrect: true })
    })
})
