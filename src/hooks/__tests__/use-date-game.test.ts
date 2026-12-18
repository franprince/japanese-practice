import { describe, expect, it, mock } from "bun:test"
import { renderHook, act } from "@testing-library/react"
import { useDateGame } from "../use-date-game"
import { useSessionProgress } from "../use-session-progress"
import { generateDateQuestion, generateFullDateQuestion, type DateMode, type DateQuestion } from "@/lib/japanese/dates"

const t = (key: string) => key

describe("useDateGame", () => {
    it.each([
        "ichigatsu tsuitachi",
        "ICHIGATSU\tTSUITACHI",
        "\n ichigatsu   tsuitachi \u3000",
        "ichigatsutsuitachi",
        "いちがつ\u3000ついたち",
    ])("accepts full-date answers with consistent whitespace normalization: %s", input => {
        const questions = [generateFullDateQuestion(() => 0)]
        const { result } = renderHook(() => {
            const session = useSessionProgress<DateQuestion>()
            const game = useDateGame({
                mode: "full", t, sessionId: session.sessionId,
                onSessionEvent: session.handleSessionEvent,
                onQuestionMissed: session.onQuestionMissed, reviewQuestions: questions,
            })
            return { session, game }
        })
        expect(result.current.game.question!.romaji).toBe("ichigatsu tsuitachi")
        act(() => result.current.game.setUserInput(input))
        act(() => result.current.game.handleSubmit())
        expect(result.current.game).toMatchObject({ userInput: input, showResult: true, isCorrect: true })
        expect(result.current.session).toMatchObject({ score: 10, answeredCount: 1, correctCount: 1 })
        expect(result.current.session.sessionSummaryProps.missedCount).toBe(0)
    })

    it("continues rejecting a different date after normalizing whitespace", () => {
        const questions = [generateFullDateQuestion(() => 0)]
        const events = mock()
        const { result } = renderHook(() => useDateGame({
            mode: "full", t, sessionId: 0, onSessionEvent: events, reviewQuestions: questions,
        }))
        act(() => result.current.setUserInput("ichigatsu  futsuka"))
        act(() => result.current.handleSubmit())
        expect(result.current.isCorrect).toBe(false)
        expect(events).toHaveBeenCalledWith({ type: "answer-submitted", sessionId: 0, questionId: 1, correct: false })
    })

    it("toggling showNumbers changes only the display format, not the question", () => {
        const { result } = renderHook(() =>
            useDateGame({ mode: "months", sessionId: 0, onSessionEvent: mock(), t })
        )

        const questionBefore = result.current.question
        expect(questionBefore).not.toBeNull()

        act(() => {
            result.current.setShowNumbers(true)
        })

        expect(result.current.question).toBe(questionBefore)
        expect(result.current.userInput).toBe("")

        act(() => {
            result.current.setShowNumbers(false)
        })

        expect(result.current.question).toBe(questionBefore)
    })

    it("preserves a partially typed answer across the toggle", () => {
        const { result } = renderHook(() =>
            useDateGame({ mode: "week_days", sessionId: 0, onSessionEvent: mock(), t })
        )

        act(() => {
            result.current.setUserInput("ge")
        })
        expect(result.current.userInput).toBe("ge")

        const questionBefore = result.current.question
        act(() => {
            result.current.setShowNumbers(true)
        })

        // The question itself must not change — only display formatting does —
        // and the user's in-progress answer must survive the toggle.
        expect(result.current.question).toBe(questionBefore)
        expect(result.current.userInput).toBe("ge")
    })

    it("preserves question, typed input, feedback, and review index across en/es/ja locale switches", () => {
        const locales = {
            en: (key: string) => `en:${key}`,
            es: (key: string) => `es:${key}`,
            ja: (key: string) => `ja:${key}`,
        }
        const { result, rerender } = renderHook(
            ({ lang }: { lang: keyof typeof locales }) => useDateGame({
                mode: "week_days",
                sessionId: 0,
                onSessionEvent: mock(),
                t: locales[lang],
            }),
            { initialProps: { lang: "en" as keyof typeof locales } },
        )

        const initial = result.current.question!
        expect(initial.display).toStartWith("en:")
        act(() => result.current.setUserInput("ge"))

        rerender({ lang: "es" })
        expect(result.current.question).toMatchObject({
            answer: initial.answer,
            romaji: initial.romaji,
            kanji: initial.kanji,
            displayNumber: initial.displayNumber,
        })
        expect(result.current.question!.display).toStartWith("es:")
        expect(result.current.userInput).toBe("ge")
        expect(result.current.showResult).toBe(false)

        // Submit answer, then switch to Japanese and verify feedback & input stay intact
        act(() => result.current.setUserInput(initial.romaji))
        act(() => result.current.handleSubmit())
        expect(result.current).toMatchObject({ showResult: true, isCorrect: true })

        rerender({ lang: "ja" })
        expect(result.current.question).toMatchObject({
            answer: initial.answer,
            romaji: initial.romaji,
            kanji: initial.kanji,
            displayNumber: initial.displayNumber,
        })
        expect(result.current.question!.display).toStartWith("ja:")
        expect(result.current).toMatchObject({ userInput: initial.romaji, showResult: true, isCorrect: true })
    })

    it("preserves mistake review index across locale switches", () => {
        const reviewQuestions: DateQuestion[] = [
            { display: "Monday", displayName: "Monday", displayNumber: "2", answer: "げつようび", romaji: "getsuyoubi", kanji: "月曜日" },
            { display: "Tuesday", displayName: "Tuesday", displayNumber: "3", answer: "かようび", romaji: "kayoubi", kanji: "火曜日" },
        ]
        const { result, rerender } = renderHook(
            ({ translate }: { translate: (key: string) => string }) => useDateGame({
                mode: "week_days",
                sessionId: 1,
                onSessionEvent: mock(),
                reviewQuestions,
                t: translate,
            }),
            { initialProps: { translate: (key: string) => `en:${key}` } },
        )

        expect(result.current.question).toBe(reviewQuestions[0]!)
        act(() => result.current.generateNewQuestion())
        expect(result.current.question).toBe(reviewQuestions[1]!)

        rerender({ translate: (key: string) => `es:${key}` })
        expect(result.current.question).toBe(reviewQuestions[1]!)
    })

    it("does not auto-focus inputRef on mount and increments roundId on skip and next", () => {
        const focusSpy = mock()
        const { result } = renderHook(() =>
            useDateGame({ mode: "months", sessionId: 0, onSessionEvent: mock(), t })
        )
        result.current.inputRef.current = { focus: focusSpy } as unknown as HTMLInputElement

        const initialRoundId = result.current.roundId
        expect(focusSpy).not.toHaveBeenCalled()

        act(() => { result.current.setShowNumbers(true) })
        expect(result.current.roundId).toBe(initialRoundId)
        expect(focusSpy).not.toHaveBeenCalled()

        act(() => { result.current.handleSkip() })
        expect(result.current.roundId).toBe(initialRoundId + 1)
        expect(focusSpy).not.toHaveBeenCalled()

        act(() => { result.current.generateNewQuestion() })
        expect(result.current.roundId).toBe(initialRoundId + 2)
        expect(focusSpy).not.toHaveBeenCalled()
    })

    it("resets showNumbers when switching modes and keeps it false outside months mode", () => {
        const onSessionEvent = mock()
        const { result, rerender } = renderHook(
            ({ mode }: { mode: DateMode }) => useDateGame({ mode, sessionId: 1, onSessionEvent, t }),
            { initialProps: { mode: "months" as DateMode } }
        )

        expect(result.current.showNumbers).toBe(false)
        act(() => result.current.setShowNumbers(true))
        expect(result.current.showNumbers).toBe(true)

        rerender({ mode: "week_days" })
        expect(result.current.showNumbers).toBe(false)
        act(() => result.current.setShowNumbers(true))
        expect(result.current.showNumbers).toBe(false)

        rerender({ mode: "full" })
        expect(result.current.showNumbers).toBe(false)
        act(() => result.current.setShowNumbers(true))
        expect(result.current.showNumbers).toBe(false)

        rerender({ mode: "months" })
        expect(result.current.showNumbers).toBe(false)
    })

    for (const mode of ["months", "week_days", "full"] as const) {
        it(`accepts both hiragana and romaji answers in ${mode} mode`, () => {
            const question = generateDateQuestion(mode, t, () => 0.25)

            for (const answer of [question.answer, question.romaji]) {
                const { result } = renderHook(() =>
                    useDateGame({ mode, sessionId: 1, onSessionEvent: mock(), t, reviewQuestions: [question] })
                )
                act(() => result.current.setUserInput(answer))
                act(() => result.current.handleSubmit())
                expect(result.current.showResult).toBe(true)
                expect(result.current.isCorrect).toBe(true)
            }
        })
    }

    it.each([
        {
            label: "macron romaji (mokuyōbi)",
            mode: "week_days" as DateMode,
            question: { display: "Thursday", displayName: "Thursday", displayNumber: "5", answer: "もくようび", romaji: "mokuyoubi", kanji: "木曜日" },
            input: "mokuyōbi",
        },
        {
            label: "Hepburn apostrophe (kin'youbi)",
            mode: "week_days" as DateMode,
            question: { display: "Friday", displayName: "Friday", displayNumber: "6", answer: "きんようび", romaji: "kinyoubi", kanji: "金曜日" },
            input: "kin'youbi",
        },
        {
            label: "Kunrei-shiki romaji (sigatu)",
            mode: "months" as DateMode,
            question: { display: "April", displayName: "April", displayNumber: "4", answer: "しがつ", romaji: "shigatsu", kanji: "四月" },
            input: "sigatu",
        },
        {
            label: "katakana (モクヨウビ)",
            mode: "week_days" as DateMode,
            question: { display: "Thursday", displayName: "Thursday", displayNumber: "5", answer: "もくようび", romaji: "mokuyoubi", kanji: "木曜日" },
            input: "モクヨウビ",
        },
        {
            label: "full-width romaji (ｍｏｋｕｙｏｕｂｉ)",
            mode: "week_days" as DateMode,
            question: { display: "Thursday", displayName: "Thursday", displayNumber: "5", answer: "もくようび", romaji: "mokuyoubi", kanji: "木曜日" },
            input: "ｍｏｋｕｙｏｕｂｉ",
        },
    ])("accepts normalized input variant: $label", ({ mode, question, input }) => {
        const { result } = renderHook(() =>
            useDateGame({ mode, sessionId: 1, onSessionEvent: mock(), t, reviewQuestions: [question] })
        )
        act(() => result.current.setUserInput(input))
        act(() => result.current.handleSubmit())
        expect(result.current.showResult).toBe(true)
        expect(result.current.isCorrect).toBe(true)
    })

    it.each([
        { day: 17, hiragana: "さんがつじゅうななにち", romaji: "sangatsu juunananichi", compactRomaji: "sangatsujuunananichi" },
        { day: 19, hiragana: "さんがつじゅうくにち", romaji: "sangatsu juukunichi", compactRomaji: "sangatsujuukunichi" },
        { day: 27, hiragana: "さんがつにじゅうななにち", romaji: "sangatsu nijuunananichi", compactRomaji: "sangatsunijuunananichi" },
        { day: 29, hiragana: "さんがつにじゅうくにち", romaji: "sangatsu nijuukunichi", compactRomaji: "sangatsunijuukunichi" },
    ])("accepts alternate hiragana and romaji readings for March $day in Full Dates mode", ({ day, hiragana, romaji, compactRomaji }) => {
        const values = [2 / 12, (day - 1) / 31]
        let idx = 0
        const question = generateFullDateQuestion(t, () => values[idx++] ?? 0)
        expect(question.displayNumber).toBe(`3/${day}`)

        for (const input of [hiragana, romaji, compactRomaji]) {
            const { result } = renderHook(() =>
                useDateGame({ mode: "full", sessionId: 1, onSessionEvent: mock(), t, reviewQuestions: [question] })
            )
            act(() => result.current.setUserInput(input))
            act(() => result.current.handleSubmit())
            expect(result.current.showResult).toBe(true)
            expect(result.current.isCorrect).toBe(true)
        }
    })
})
