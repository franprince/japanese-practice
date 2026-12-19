import { StrictMode } from "react"
import { describe, expect, it, mock, spyOn, beforeEach, afterEach } from "bun:test"
import { renderHook, act, waitFor } from "@testing-library/react"
import type { JapaneseWord, ErrorDetectionResult } from "@/types/japanese"
import * as detection from "@/lib/japanese/shared"
import { useSessionProgress } from "../use-session-progress"

type Resolver = (word: JapaneseWord) => void
let resolvers: Resolver[] = []

import * as words from "@/lib/japanese/words"
import * as wordsets from "@/lib/japanese/wordsets"
import { useWordGame } from "../use-word-game"

let restoreSelectors: () => void
beforeEach(() => {
    const pending = () => new Promise<JapaneseWord>(resolve => { resolvers.push(resolve) })
    const vocabulary = spyOn(words, "getRandomWord").mockImplementation(pending)
    const characters = spyOn(words, "getRandomCharacter").mockImplementation(pending)
    restoreSelectors = () => { vocabulary.mockRestore(); characters.mockRestore() }
})
afterEach(() => restoreSelectors())

const filter = { selectedGroups: [], minLength: 1, maxLength: 6 }
const word = (romaji: string): JapaneseWord => ({ kana: "あ", romaji, type: "hiragana", groups: [] })
const incorrect: ErrorDetectionResult = {
    characters: [{ kana: "あ", expectedRomaji: ["a"], userInput: "wrong", isCorrect: false }],
    isFullyCorrect: false,
    correctCount: 0,
    incorrectCount: 1,
    extraInput: "",
}

function renderWordSession(target = 10) {
    resolvers = []
    return renderHook(() => {
        const session = useSessionProgress({ basePoints: 1, defaultTargetCount: target })
        const game = useWordGame({
            mode: "hiragana", filter, gameType: "words",
            disableNext: session.sessionComplete, suppressFocus: true, lang: "es",
            sessionId: session.sessionId, onSessionEvent: session.handleSessionEvent,
        })
        return { session, game }
    })
}

async function resolveWord(index = resolvers.length - 1, value = "a") {
    await act(async () => { resolvers[index]!(word(value)) })
}

describe("Words session integration", () => {
    it("admits a synchronous correct answer before an immediate Skip", async () => {
        const { result } = renderWordSession()
        await resolveWord()
        act(() => {
            result.current.game.checkAnswer("a")
            result.current.game.skipWord()
        })
        expect(result.current.session).toMatchObject({ answeredCount: 1, correctCount: 1, submittedCount: 1, score: 1 })
        expect(result.current.game.feedback).toBe("correct")
    })
    it("keeps the most recent question when loads resolve out of order", async () => {
        const { result } = renderWordSession()
        expect(resolvers).toHaveLength(1)
        act(() => { void result.current.game.loadNewWord() })
        expect(resolvers).toHaveLength(2)
        await resolveWord(1, "second")
        await resolveWord(0, "first")
        expect(result.current.game.currentWord?.romaji).toBe("second")
    })

    it("scores one point once for duplicate submissions and locks at the target", async () => {
        const { result } = renderWordSession(1)
        await resolveWord()
        await act(async () => {
            result.current.game.checkAnswer("a")
            result.current.game.checkAnswer("a")
        })
        expect(result.current.session.score).toBe(1)
        expect(result.current.session.answeredCount).toBe(1)
        expect(result.current.session.sessionComplete).toBe(true)
        expect(result.current.game.feedback).toBe("correct")
        await act(async () => {
            result.current.game.skipWord()
            result.current.game.checkAnswer("a")
            await result.current.game.loadNewWord()
        })
        expect(result.current.session.answeredCount).toBe(1)
        expect(resolvers).toHaveLength(1)
        act(() => { result.current.session.resetSession() })
        await resolveWord()
        expect(result.current.session.score).toBe(0)
        expect(result.current.game.feedback).toBeNull()
        expect(result.current.game.userInput).toBe("")
    })

    it("retains the final word on a language change and loads the new language after restart", async () => {
        resolvers = []
        const { result, rerender } = renderHook(
            ({ lang }: { lang: "en" | "es" }) => {
                const session = useSessionProgress({ basePoints: 1, defaultTargetCount: 1 })
                const game = useWordGame({
                    mode: "hiragana", filter, gameType: "words",
                    disableNext: session.sessionComplete, suppressFocus: true, lang,
                    sessionId: session.sessionId, onSessionEvent: session.handleSessionEvent,
                })
                return { session, game }
            },
            { initialProps: { lang: "es" } },
        )
        await resolveWord()
        const finalWord = result.current.game.currentWord
        await act(async () => { result.current.game.checkAnswer("a") })
        expect(result.current.session.sessionComplete).toBe(true)

        rerender({ lang: "en" })
        expect(resolvers).toHaveLength(1)
        expect(result.current.game.currentWord).toBe(finalWord)
        expect(result.current.game).toMatchObject({ feedback: "correct", isLoading: false })
        expect(result.current.session).toMatchObject({ answeredCount: 1, score: 1, sessionComplete: true })

        act(() => result.current.session.resetSession())
        expect(resolvers).toHaveLength(2)
        expect(words.getRandomWord).toHaveBeenLastCalledWith("hiragana", filter, "en")
        await resolveWord(1, "new-language")
        expect(result.current.game.currentWord?.romaji).toBe("new-language")
        expect(result.current.game).toMatchObject({ feedback: null, userInput: "", isLoading: false })
        expect(result.current.session).toMatchObject({ answeredCount: 0, score: 0, sessionComplete: false })
    })

    it("stamps loaded meanings with the dataset language so they stay tagged across locale switches and in the deck", async () => {
        resolvers = []
        const onQuestionMissed = mock()
        const { result, rerender } = renderHook(
            ({ lang }: { lang: "en" | "es" | "ja" }) => useWordGame({
                mode: "hiragana", filter, gameType: "words",
                disableNext: false, suppressFocus: true, lang,
                sessionId: 1, onSessionEvent: () => {}, onQuestionMissed,
            }),
            { initialProps: { lang: "es" } },
        )
        const compactProto = Object.defineProperties({}, {
            romaji: { enumerable: true, get() { return "inu" } },
            groups: { enumerable: true, get() { return ["h-vowels", "h-n"] } },
        })
        const compactWord = Object.assign(Object.create(compactProto), {
            kana: "いぬ", type: "hiragana", meaning: "perro",
        }) as JapaneseWord
        await act(async () => { resolvers[0]!(compactWord) })
        expect(result.current.currentWord?.meaningLang).toBe("es")
        expect(result.current.currentWord?.romaji).toBe("inu")
        expect(result.current.currentWord?.groups).toEqual(["h-vowels", "h-n"])

        rerender({ lang: "en" })
        expect(result.current.currentWord?.meaning).toBe("perro")
        expect(result.current.currentWord?.meaningLang).toBe("es")

        await act(async () => { result.current.skipWord() })
        expect(onQuestionMissed).toHaveBeenCalledTimes(1)
        expect(onQuestionMissed.mock.calls[0]![0].word).toMatchObject({
            meaning: "perro", meaningLang: "es", romaji: "inu", groups: ["h-vowels", "h-n"],
        })
    })

    it("keeps submission accuracy separate from skips using session counts", async () => {
        const { result } = renderWordSession()
        await resolveWord()
        await act(async () => { result.current.game.checkAnswer("a") })
        act(() => { void result.current.game.loadNewWord() })
        await resolveWord()
        act(() => {
            result.current.game.skipWord()
            result.current.game.skipWord()
        })
        expect(result.current.session.answeredCount).toBe(2)
        expect(result.current.session.correctCount).toBe(1)
        expect(result.current.session.submittedCount).toBe(1)
        expect(result.current.session.answerAccuracy).toBe(100)
        expect(result.current.session.accuracy).toBe(50)
        expect(result.current.session.streak).toBe(0)
        expect(result.current.game.feedback).toBe("incorrect")
    })

    for (const invalidate of ["skip", "next", "restart", "unmount"] as const) {
        it(`discards delayed validation after ${invalidate}`, async () => {
            let resolveDetection!: (value: ErrorDetectionResult) => void
            const validate = spyOn(detection, "detectErrors").mockImplementation(() => new Promise(resolve => { resolveDetection = resolve }))
            try {
                const { result, unmount } = renderWordSession()
                await resolveWord()
                act(() => {
                    result.current.game.checkAnswer("wrong")
                    result.current.game.checkAnswer("wrong")
                })
                expect(validate).toHaveBeenCalledTimes(1)
                act(() => {
                    if (invalidate === "skip") result.current.game.skipWord()
                    if (invalidate === "next") void result.current.game.loadNewWord()
                    if (invalidate === "restart") result.current.session.resetSession()
                    if (invalidate === "unmount") unmount()
                })
                await act(async () => { resolveDetection(incorrect) })
                if (invalidate === "unmount") return
                if (invalidate === "next" || invalidate === "restart") await resolveWord()
                expect(result.current.session.answeredCount).toBe(invalidate === "skip" ? 1 : 0)
                expect(result.current.game.incorrectChars.size).toBe(0)
                expect(result.current.game.errorDetails).toBeNull()
                expect(result.current.game.feedback).toBe(invalidate === "skip" ? "incorrect" : null)
            } finally {
                validate.mockRestore()
            }
        })
    }

    it("clears accumulated character diagnostics on restart without remounting", async () => {
        const validate = spyOn(detection, "detectErrors").mockResolvedValue(incorrect)
        try {
            const { result } = renderWordSession()
            await resolveWord()
            await act(async () => { result.current.game.checkAnswer("wrong") })
            expect(result.current.game.incorrectChars.get("あ")?.count).toBe(1)
            act(() => { result.current.session.resetSession("infinite", 5) })
            await resolveWord()
            expect(result.current.session.sessionId).toBe(1)
            expect(result.current.session.playMode).toBe("infinite")
            expect(result.current.session.targetCount).toBe(5)
            expect(result.current.game.incorrectChars.size).toBe(0)
            expect(result.current.game.errorDetails).toBeNull()
        } finally {
            validate.mockRestore()
        }
    })
})


describe("Words lifecycle stability", () => {
    it("does not load on focus, equivalent filter or callback-only changes", async () => {
        resolvers = []
        const { result, rerender } = renderHook(({ suppressFocus, groups }) => useWordGame({
            mode: "hiragana", filter: { ...filter, selectedGroups: groups }, gameType: "words",
            disableNext: false, suppressFocus, lang: "en", sessionId: 0, onSessionEvent: mock(),
        }), { initialProps: { suppressFocus: true, groups: ["a", "b"] } })
        await resolveWord()
        act(() => result.current.setUserInput("partial"))
        const currentWord = result.current.currentWord
        rerender({ suppressFocus: false, groups: ["b", "a"] })
        expect(resolvers).toHaveLength(1)
        expect(result.current.currentWord).toBe(currentWord)
        expect(result.current.userInput).toBe("partial")
    })

    it("keeps currentWord, userInput, and errorDetails without reloading when switching between en and ja", async () => {
        resolvers = []
        const validate = spyOn(detection, "detectErrors").mockResolvedValue(incorrect)
        try {
            const { result, rerender } = renderHook(
                ({ lang }: { lang: "en" | "ja" | "es" }) => useWordGame({
                    mode: "hiragana", filter, gameType: "words",
                    disableNext: false, suppressFocus: true, lang, sessionId: 0, onSessionEvent: mock(),
                }),
                { initialProps: { lang: "en" as "en" | "ja" | "es" } },
            )
            await resolveWord(0, "a")
            const currentWord = result.current.currentWord
            act(() => result.current.setUserInput("wrong"))
            await act(async () => { await result.current.checkAnswer("wrong") })
            expect(result.current.errorDetails).toEqual(incorrect)

            rerender({ lang: "ja" })
            expect(resolvers).toHaveLength(1)
            expect(result.current.isLoading).toBe(false)
            expect(result.current.currentWord).toBe(currentWord)
            expect(result.current.userInput).toBe("wrong")
            expect(result.current.errorDetails).toEqual(incorrect)

            rerender({ lang: "en" })
            expect(resolvers).toHaveLength(1)
            expect(result.current.isLoading).toBe(false)
            expect(result.current.currentWord).toBe(currentWord)
            expect(result.current.userInput).toBe("wrong")
            expect(result.current.errorDetails).toEqual(incorrect)
        } finally {
            validate.mockRestore()
        }
    })

    it("keeps selectedOption without reloading on en/ja switch in Guess mode", async () => {
        const selected = spyOn(words, "getRandomCharacter").mockResolvedValue(word("a"))
        try {
            const { result, rerender } = renderHook(
                ({ lang }: { lang: "en" | "ja" }) => useWordGame({
                    mode: "hiragana", filter, gameType: "guess",
                    disableNext: false, suppressFocus: true, lang, sessionId: 0, onSessionEvent: mock(),
                }),
                { initialProps: { lang: "en" as "en" | "ja" } },
            )
            await waitFor(() => expect(result.current.options).toHaveLength(3))
            const wrongOption = result.current.options!.find(option => option !== "a")!
            await act(async () => { await result.current.checkAnswer(wrongOption) })
            const currentWord = result.current.currentWord

            rerender({ lang: "ja" })
            expect(result.current.isLoading).toBe(false)
            expect(result.current.currentWord).toBe(currentWord)
            expect(result.current.selectedOption).toBe(wrongOption)
            expect(result.current.feedback).toBe("incorrect")
        } finally {
            selected.mockRestore()
        }
    })

    it("defers dataset reload to the next question when switching between en and es", async () => {
        resolvers = []
        const { result, rerender } = renderHook(
            ({ lang }: { lang: "en" | "es" }) => useWordGame({
                mode: "hiragana", filter, gameType: "words",
                disableNext: false, suppressFocus: true, lang, sessionId: 0, onSessionEvent: mock(),
            }),
            { initialProps: { lang: "en" as "en" | "es" } },
        )
        await resolveWord(0, "english-word")
        const initialWord = result.current.currentWord
        act(() => result.current.setUserInput("eng"))

        // Switching to es keeps the active word and input without reloading
        rerender({ lang: "es" })
        expect(resolvers).toHaveLength(1)
        expect(result.current.isLoading).toBe(false)
        expect(result.current.currentWord).toBe(initialWord)
        expect(result.current.userInput).toBe("eng")

        // Advancing to the next question loads from the es dataset
        act(() => { void result.current.loadNewWord() })
        expect(resolvers).toHaveLength(2)
        expect(words.getRandomWord).toHaveBeenLastCalledWith("hiragana", filter, "es")
        await resolveWord(1, "spanish-word")
        expect(result.current.isLoading).toBe(false)
        expect(result.current.currentWord?.romaji).toBe("spanish-word")
        expect(result.current.userInput).toBe("")
    })
    it("commits only the current request after Strict Mode effect replay", async () => {
        resolvers = []
        const outcomes = mock()
        const { result, unmount } = renderHook(() => useWordGame({
            mode: "hiragana", filter, gameType: "words", disableNext: false,
            suppressFocus: true, lang: "en", sessionId: 0, onSessionEvent: outcomes,
        }), { wrapper: StrictMode })
        expect(resolvers).toHaveLength(2)
        await resolveWord(1, "current")
        await resolveWord(0, "obsolete")
        expect(result.current.currentWord?.romaji).toBe("current")
        expect(outcomes).not.toHaveBeenCalled()
        const before = result.current.currentWord
        act(() => { void result.current.loadNewWord() })
        unmount()
        await resolveWord(2, "unmounted")
        expect(result.current.currentWord).toBe(before)
    })

    it("reloads after disableNext toggles while a request is in flight", async () => {
        resolvers = []
        const { result, rerender } = renderHook(
            ({ disableNext }: { disableNext: boolean }) => useWordGame({
                mode: "hiragana", filter, gameType: "words",
                disableNext, suppressFocus: true, lang: "en", sessionId: 0, onSessionEvent: mock(),
            }),
            { initialProps: { disableNext: false } },
        )
        await resolveWord(0, "first")
        act(() => { void result.current.loadNewWord() })
        expect(resolvers).toHaveLength(2)
        expect(result.current.isLoading).toBe(true)

        rerender({ disableNext: true })
        await resolveWord(1, "discarded")
        expect(result.current.currentWord?.romaji).toBe("first")

        rerender({ disableNext: false })
        expect(resolvers).toHaveLength(3)
        await resolveWord(2, "reloaded")
        expect(result.current.isLoading).toBe(false)
        expect(result.current.currentWord?.romaji).toBe("reloaded")
    })

    it("keeps the loaded question when disableNext toggles with no request in flight", async () => {
        resolvers = []
        const { result, rerender } = renderHook(
            ({ disableNext }: { disableNext: boolean }) => useWordGame({
                mode: "hiragana", filter, gameType: "words",
                disableNext, suppressFocus: true, lang: "en", sessionId: 0, onSessionEvent: mock(),
            }),
            { initialProps: { disableNext: false } },
        )
        await resolveWord(0, "first")
        rerender({ disableNext: true })
        rerender({ disableNext: false })
        expect(resolvers).toHaveLength(1)
        expect(result.current.isLoading).toBe(false)
        expect(result.current.currentWord?.romaji).toBe("first")
    })
})


describe("Guess selection characterization", () => {
    it("requests one character and falls back after ten repeated distractors", async () => {
        const selected = spyOn(words, "getRandomCharacter").mockResolvedValue(word("a"))
        let step = 0
        const random = spyOn(Math, "random").mockImplementation(() => [0.1, 0.2, 0.3][step++ % 3]!)
        try {
            const { result } = renderHook(() => useWordGame({
                mode: "both", filter: { ...filter, minLength: 3, maxLength: 6 }, gameType: "guess",
                disableNext: false, suppressFocus: true, lang: "en", sessionId: 0, onSessionEvent: mock(),
            }))
            await waitFor(() => expect(result.current.options).toHaveLength(3))
            expect(selected).toHaveBeenCalledTimes(11)
            expect(selected).toHaveBeenLastCalledWith("both", { ...filter, minLength: 1, maxLength: 1 })
            expect(new Set(result.current.options).size).toBe(3)
            expect(result.current.options).toContain("a")
        } finally { selected.mockRestore(); random.mockRestore() }
    })

    it("tracks selectedOption on Guess submission and resets it on loadNewWord", async () => {
        const selected = spyOn(words, "getRandomCharacter").mockResolvedValue(word("a"))
        try {
            const { result } = renderHook(() => useWordGame({
                mode: "hiragana", filter, gameType: "guess",
                disableNext: false, suppressFocus: true, lang: "en", sessionId: 0, onSessionEvent: mock(),
            }))
            await waitFor(() => expect(result.current.options).toHaveLength(3))
            expect(result.current.selectedOption).toBeNull()

            const wrongOption = result.current.options!.find((opt) => opt !== "a")!
            await act(async () => { result.current.checkAnswer(wrongOption) })
            expect(result.current.selectedOption).toBe(wrongOption)
            expect(result.current.feedback).toBe("incorrect")

            await act(async () => { await result.current.loadNewWord() })
            expect(result.current.selectedOption).toBeNull()
            expect(result.current.feedback).toBeNull()
        } finally { selected.mockRestore() }
    })
})

describe("Words load errors and retry", () => {
    it("surfaces loadError on rejected getRandomWord and recovers on retry", async () => {
        const consoleError = spyOn(console, "error").mockImplementation(() => {})
        let rejectFirst!: (reason?: unknown) => void
        let resolveRetry!: (value: JapaneseWord | null) => void
        const getWord = spyOn(words, "getRandomWord")
            .mockImplementationOnce(() => new Promise((_, reject) => { rejectFirst = reject }))
            .mockImplementationOnce(() => new Promise(resolve => { resolveRetry = resolve }))
        try {
            const { result } = renderHook(() => useWordGame({
                mode: "hiragana", filter, gameType: "words",
                disableNext: false, suppressFocus: true, lang: "en", sessionId: 0, onSessionEvent: mock(),
            }))
            await act(async () => { rejectFirst(new Error("network down")) })
            expect(result.current).toMatchObject({
                loadError: true,
                noWordsAvailable: false,
                currentWord: null,
                displayRomaji: "",
                options: null,
                isLoading: false,
            })

            act(() => { void result.current.loadNewWord() })
            expect(result.current).toMatchObject({ loadError: false, isLoading: true })

            await act(async () => { resolveRetry(word("recovered")) })
            expect(result.current).toMatchObject({
                loadError: false,
                noWordsAvailable: false,
                isLoading: false,
                displayRomaji: "recovered",
            })
            expect(result.current.currentWord?.romaji).toBe("recovered")
        } finally {
            getWord.mockRestore()
            consoleError.mockRestore()
        }
    })

    it("surfaces loadError on rejected Guess distractor fetch and recovers on retry", async () => {
        const consoleError = spyOn(console, "error").mockImplementation(() => {})
        const getChar = spyOn(words, "getRandomCharacter")
            .mockResolvedValueOnce(word("a"))
            .mockRejectedValueOnce(new Error("distractor failed"))
            .mockResolvedValueOnce(word("i"))
            .mockResolvedValueOnce(word("u"))
            .mockResolvedValueOnce(word("e"))
        try {
            const { result } = renderHook(() => useWordGame({
                mode: "hiragana", filter, gameType: "guess",
                disableNext: false, suppressFocus: true, lang: "en", sessionId: 0, onSessionEvent: mock(),
            }))
            await waitFor(() => expect(result.current.isLoading).toBe(false))
            expect(result.current).toMatchObject({
                loadError: true,
                noWordsAvailable: false,
                currentWord: null,
                displayRomaji: "",
                options: null,
            })

            await act(async () => { await result.current.loadNewWord() })
            expect(result.current).toMatchObject({
                loadError: false,
                noWordsAvailable: false,
                isLoading: false,
            })
            expect(result.current.currentWord?.romaji).toBe("i")
            expect(result.current.options).toHaveLength(3)
            expect(result.current.options).toContain("i")
        } finally {
            getChar.mockRestore()
            consoleError.mockRestore()
        }
    })

    it("keeps genuine empty-filter null results as noWordsAvailable without loadError", async () => {
        const getWord = spyOn(words, "getRandomWord").mockResolvedValueOnce(null)
        try {
            const { result } = renderHook(() => useWordGame({
                mode: "hiragana", filter, gameType: "words",
                disableNext: false, suppressFocus: true, lang: "en", sessionId: 0, onSessionEvent: mock(),
            }))
            await waitFor(() => expect(result.current.isLoading).toBe(false))
            expect(result.current).toMatchObject({
                noWordsAvailable: true,
                loadError: false,
                currentWord: null,
                options: null,
            })
        } finally {
            getWord.mockRestore()
        }
    })

    it("retries an empty pool once the background tier upgrade lands for its language", async () => {
        let emit: ((event: wordsets.WordsetEvent) => void) | undefined
        const subscribe = spyOn(wordsets, "subscribeWordsetUpdates").mockImplementation(listener => {
            emit = listener
            return () => { emit = undefined }
        })
        const getWord = spyOn(words, "getRandomWord")
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce(word("upgraded"))
        try {
            const { result } = renderHook(() => useWordGame({
                mode: "hiragana", filter, gameType: "words",
                disableNext: false, suppressFocus: true, lang: "en", sessionId: 0, onSessionEvent: mock(),
            }))
            await waitFor(() => expect(result.current.noWordsAvailable).toBe(true))
            expect(emit).toBeDefined()

            await act(async () => { emit?.({ type: "tier-upgraded", lang: "es" }) })
            expect(getWord).toHaveBeenCalledTimes(1)
            expect(result.current.noWordsAvailable).toBe(true)

            await act(async () => { emit?.({ type: "tier-upgraded", lang: "en" }) })
            await waitFor(() => expect(result.current.currentWord?.romaji).toBe("upgraded"))
            expect(result.current.noWordsAvailable).toBe(false)
            expect(emit).toBeUndefined()
        } finally {
            getWord.mockRestore()
            subscribe.mockRestore()
        }
    })

    it("clears loadError when filters, mode, or language change", async () => {
        const consoleError = spyOn(console, "error").mockImplementation(() => {})
        let resolveNext!: (value: JapaneseWord | null) => void
        const getWord = spyOn(words, "getRandomWord")
            .mockRejectedValueOnce(new Error("initial failure"))
            .mockImplementationOnce(() => new Promise(resolve => { resolveNext = resolve }))
        try {
            const { result, rerender } = renderHook(
                ({ lang }: { lang: "en" | "es" }) => useWordGame({
                    mode: "hiragana", filter, gameType: "words",
                    disableNext: false, suppressFocus: true, lang, sessionId: 0, onSessionEvent: mock(),
                }),
                { initialProps: { lang: "en" as "en" | "es" } },
            )
            await waitFor(() => expect(result.current.loadError).toBe(true))

            rerender({ lang: "es" })
            expect(result.current).toMatchObject({ loadError: false, isLoading: true })

            await act(async () => { resolveNext(word("ok")) })
            expect(result.current).toMatchObject({ loadError: false, isLoading: false })
            expect(result.current.currentWord?.romaji).toBe("ok")
        } finally {
            getWord.mockRestore()
            consoleError.mockRestore()
        }
    })

    it("ignores stale rejected requests after a newer request succeeds", async () => {
        const consoleError = spyOn(console, "error").mockImplementation(() => {})
        const pending: Array<{ resolve: (value: JapaneseWord | null) => void; reject: (reason?: unknown) => void }> = []
        const getWord = spyOn(words, "getRandomWord").mockImplementation(
            () => new Promise((resolve, reject) => { pending.push({ resolve, reject }) }),
        )
        try {
            const { result } = renderHook(() => useWordGame({
                mode: "hiragana", filter, gameType: "words",
                disableNext: false, suppressFocus: true, lang: "en", sessionId: 0, onSessionEvent: mock(),
            }), { wrapper: StrictMode })
            expect(pending).toHaveLength(2)

            await act(async () => { pending[1]!.resolve(word("fresh")) })
            await act(async () => { pending[0]!.reject(new Error("stale failure")) })

            expect(result.current).toMatchObject({
                loadError: false,
                noWordsAvailable: false,
                isLoading: false,
            })
            expect(result.current.currentWord?.romaji).toBe("fresh")
        } finally {
            getWord.mockRestore()
            consoleError.mockRestore()
        }
    })

    it("does not auto-focus inputRef on initial load and increments roundId across rounds", async () => {
        resolvers = []
        const focusSpy = mock()
        const { result } = renderHook(() => useWordGame({
            mode: "hiragana", filter, gameType: "words",
            disableNext: false, suppressFocus: false, lang: "en", sessionId: 0, onSessionEvent: mock(),
        }))
        result.current.inputRef.current = { focus: focusSpy } as unknown as HTMLInputElement

        expect(result.current.roundId).toBeNull()
        await resolveWord(0, "first")
        await new Promise((resolve) => requestAnimationFrame(resolve))
        expect(focusSpy).not.toHaveBeenCalled()
        const firstRoundId = result.current.roundId
        expect(firstRoundId).toBeGreaterThan(0)

        act(() => { void result.current.loadNewWord() })
        await resolveWord(1, "second")
        await new Promise((resolve) => requestAnimationFrame(resolve))
        expect(focusSpy).not.toHaveBeenCalled()
        expect(result.current.roundId).toBeGreaterThan(firstRoundId!)
    })
})

describe("Words keyboard shortcuts", () => {
    it("selects options with keys 1-3 only when focused inside [data-game-card] and advances with Enter in guess mode", async () => {
        const getChar = spyOn(words, "getRandomCharacter")
            .mockResolvedValueOnce(word("a"))
            .mockResolvedValueOnce(word("i"))
            .mockResolvedValueOnce(word("u"))
            .mockResolvedValueOnce(word("e"))
            .mockResolvedValueOnce(word("o"))
            .mockResolvedValueOnce(word("ka"))
        const card = document.createElement("div")
        card.setAttribute("data-game-card", "")
        card.tabIndex = -1
        document.body.appendChild(card)
        try {
            const { result } = renderHook(() => useWordGame({
                mode: "hiragana", filter, gameType: "guess",
                disableNext: false, suppressFocus: false, lang: "en", sessionId: 0, onSessionEvent: mock(),
            }))
            await waitFor(() => expect(result.current.options).toHaveLength(3))

            // Digits outside [data-game-card] (e.g. document.body) are ignored
            ;(document.activeElement as HTMLElement | null)?.blur()
            await act(async () => {
                window.dispatchEvent(new KeyboardEvent("keydown", { key: "2", bubbles: true }))
            })
            expect(result.current.feedback).toBeNull()
            expect(result.current.selectedOption).toBeNull()

            // Focus inside [data-game-card]; out-of-range digits and modifier keys are ignored
            card.focus()
            await act(async () => {
                card.dispatchEvent(new KeyboardEvent("keydown", { key: "0", bubbles: true }))
                card.dispatchEvent(new KeyboardEvent("keydown", { key: "4", bubbles: true }))
                card.dispatchEvent(new KeyboardEvent("keydown", { key: "1", ctrlKey: true, bubbles: true }))
                card.dispatchEvent(new KeyboardEvent("keydown", { key: "2", metaKey: true, bubbles: true }))
                card.dispatchEvent(new KeyboardEvent("keydown", { key: "3", altKey: true, bubbles: true }))
            })
            expect(result.current.feedback).toBeNull()
            expect(result.current.selectedOption).toBeNull()

            // Key "2" selects and submits options[1] when focused inside [data-game-card]
            const secondOption = result.current.options![1]!
            await act(async () => {
                card.dispatchEvent(new KeyboardEvent("keydown", { key: "2", bubbles: true }))
            })
            expect(result.current.selectedOption).toBe(secondOption)
            expect(result.current.userInput).toBe(secondOption)
            expect(result.current.feedback).toBe(secondOption === "a" ? "correct" : "incorrect")

            // Digits after feedback do not change selection
            await act(async () => {
                card.dispatchEvent(new KeyboardEvent("keydown", { key: "1", bubbles: true }))
            })
            expect(result.current.selectedOption).toBe(secondOption)

            // Enter after feedback loads the next word
            await act(async () => {
                window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
            })
            await waitFor(() => expect(result.current.currentWord?.romaji).toBe("e"))
            expect(result.current.feedback).toBeNull()
            expect(result.current.selectedOption).toBeNull()
        } finally {
            card.remove()
            getChar.mockRestore()
        }
    })

    for (const gameType of ["words", "characters"] as const) {
        it(`handles Enter and Escape in ${gameType} typed mode even when input is unfocused`, async () => {
            resolvers = []
            const { result } = renderHook(() => useWordGame({
                mode: "hiragana", filter, gameType,
                disableNext: false, suppressFocus: false, lang: "en", sessionId: 0, onSessionEvent: mock(),
            }))
            await resolveWord(0, "aiu")

            // Enter with empty/whitespace input does nothing
            act(() => result.current.setUserInput("   "))
            await act(async () => {
                window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
            })
            expect(result.current.feedback).toBeNull()

            // Escape clears input before submission
            act(() => result.current.setUserInput("partial"))
            act(() => {
                window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
            })
            expect(result.current.userInput).toBe("")

            // Native input Escape is preserved (does not clear via global handler)
            act(() => result.current.setUserInput("keep"))
            const inputEl = document.createElement("input")
            document.body.appendChild(inputEl)
            try {
                act(() => {
                    inputEl.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
                })
                expect(result.current.userInput).toBe("keep")
            } finally {
                inputEl.remove()
            }

            // Enter submits non-empty input even without input focus
            act(() => result.current.setUserInput("aiu"))
            await act(async () => {
                window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
            })
            expect(result.current.feedback).toBe("correct")

            // Escape after feedback does not clear userInput
            act(() => {
                window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
            })
            expect(result.current.userInput).toBe("aiu")

            // Enter after feedback loads the next word
            act(() => {
                window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
            })
            expect(resolvers).toHaveLength(2)
            await resolveWord(1, "kaki")
            expect(result.current.currentWord?.romaji).toBe("kaki")
            expect(result.current.feedback).toBeNull()
        })
    }

    it("disables keyboard shortcuts when suppressFocus, disableNext, dialog, or IME composition is active", async () => {
        resolvers = []
        const { result, rerender } = renderHook(
            ({ suppressFocus, disableNext }: { suppressFocus: boolean; disableNext: boolean }) => useWordGame({
                mode: "hiragana", filter, gameType: "words",
                disableNext, suppressFocus, lang: "en", sessionId: 0, onSessionEvent: mock(),
            }),
            { initialProps: { suppressFocus: true, disableNext: false } },
        )
        await resolveWord(0, "a")
        act(() => result.current.setUserInput("a"))

        // suppressFocus=true (settings overlay or mobile modal open) blocks Enter and Escape
        await act(async () => {
            window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
            window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
        })
        expect(result.current.feedback).toBeNull()
        expect(result.current.userInput).toBe("a")

        // disableNext=true (session summary open) blocks Enter and Escape
        rerender({ suppressFocus: false, disableNext: true })
        await act(async () => {
            window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
            window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
        })
        expect(result.current.feedback).toBeNull()
        expect(result.current.userInput).toBe("a")

        // Active with dialog target or IME composing blocks shortcuts
        rerender({ suppressFocus: false, disableNext: false })
        const dialog = document.createElement("div")
        dialog.setAttribute("role", "dialog")
        const dialogChild = document.createElement("div")
        dialog.appendChild(dialogChild)
        document.body.appendChild(dialog)
        try {
            await act(async () => {
                dialogChild.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
                dialogChild.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
                window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true }))
            })
            expect(result.current.feedback).toBeNull()
            expect(result.current.userInput).toBe("a")
        } finally {
            dialog.remove()
        }
    })
})

describe("server-rendered first kana question", () => {
    const serverWord: JapaneseWord = { kana: "こりぴょ", romaji: "koripyo", type: "hiragana", groups: [] }
    const initialQuestion = { mode: "hiragana" as const, gameType: "characters" as const, filter, question: { word: serverWord, options: null } }
    const renderInitial = () => {
        resolvers = []
        return renderHook(() => useWordGame({
            mode: "hiragana", filter, gameType: "characters", disableNext: false, suppressFocus: true, lang: "es",
            sessionId: 1, onSessionEvent: () => {}, initialQuestion,
        }))
    }

    it("keeps showing the server question until a fresh random one is ready", async () => {
        const { result } = renderInitial()
        expect(result.current.currentWord?.kana).toBe("こりぴょ")
        expect(result.current.isLoading).toBe(false)
        await waitFor(() => expect(resolvers.length).toBeGreaterThan(0))
        expect(result.current.currentWord?.kana).toBe("こりぴょ")
        act(() => resolvers.at(-1)!({ kana: "さく", romaji: "saku", type: "hiragana", groups: [] }))
        await waitFor(() => expect(result.current.currentWord?.kana).toBe("さく"))
    })

    it("keeps typed input when the desktop upgrade to words lands after the reroll started", async () => {
        resolvers = []
        const { result, rerender } = renderHook(({ gameType }: { gameType: "characters" | "words" }) => useWordGame({
            mode: "hiragana", filter, gameType, disableNext: false, suppressFocus: true, lang: "es",
            sessionId: 1, onSessionEvent: () => {}, initialQuestion,
        }), { initialProps: { gameType: "characters" } })
        expect(result.current.isVocabularyWord).toBe(false)
        await waitFor(() => expect(resolvers.length).toBeGreaterThan(0))
        act(() => result.current.setUserInput("wrong"))
        rerender({ gameType: "words" })
        await waitFor(() => expect(resolvers.length).toBeGreaterThan(1))
        act(() => resolvers.forEach(resolve => resolve({ kana: "さく", romaji: "saku", type: "hiragana", groups: [] })))
        await new Promise(resolve => setTimeout(resolve, 20))
        expect(result.current.userInput).toBe("wrong")
        expect(result.current.currentWord?.kana).toBe("こりぴょ")
        expect(result.current.isVocabularyWord).toBe(false)

        act(() => { void result.current.loadNewWord() })
        await resolveWord(resolvers.length - 1, "neko")
        expect(result.current.currentWord?.romaji).toBe("neko")
        expect(result.current.isVocabularyWord).toBe(true)
    })

    it("leaves the server question in place once the learner has started answering", async () => {
        const { result } = renderInitial()
        await waitFor(() => expect(resolvers.length).toBeGreaterThan(0))
        act(() => result.current.setUserInput("ko"))
        act(() => resolvers.at(-1)!({ kana: "さく", romaji: "saku", type: "hiragana", groups: [] }))
        await new Promise(resolve => setTimeout(resolve, 20))
        expect(result.current.currentWord?.kana).toBe("こりぴょ")
        expect(result.current.userInput).toBe("ko")
        expect(result.current.isVocabularyWord).toBe(false)
    })

    it("marks reviewQuestions as vocabulary words even in characters and guess modes", async () => {
        const reviewed: words.WordQuestion[] = [
            { word: { kana: "ねこ", romaji: "neko", type: "hiragana", groups: [], meaning: "cat", kanji: "猫" }, options: null },
        ]
        for (const gameType of ["characters", "guess"] as const) {
            const { result } = renderHook(() => useWordGame({
                mode: "hiragana", filter, gameType, disableNext: false, suppressFocus: true, lang: "en",
                sessionId: 1, onSessionEvent: () => {}, reviewQuestions: reviewed,
            }))
            await waitFor(() => expect(result.current.currentWord?.kana).toBe("ねこ"))
            expect(result.current.isVocabularyWord).toBe(true)
            if (gameType === "guess") {
                expect(result.current.options).toHaveLength(3)
                expect(result.current.options).toContain("neko")
            }
        }
    })

    it("skips JSON.stringify and Array.prototype.sort on keystrokes while recomputing keys on config changes", async () => {
        resolvers = []
        const stableFilter = { selectedGroups: ["b", "a"], minLength: 1, maxLength: 6 }
        const stableInitial = { mode: "hiragana" as const, gameType: "characters" as const, filter: stableFilter, question: { word: serverWord, options: null } }
        const { result, rerender } = renderHook(
            ({ mode, currentFilter }: { mode: "hiragana" | "katakana"; currentFilter: typeof stableFilter }) => useWordGame({
                mode, filter: currentFilter, gameType: "characters", disableNext: false, suppressFocus: true, lang: "es",
                sessionId: 1, onSessionEvent: () => {}, initialQuestion: stableInitial,
            }),
            { initialProps: { mode: "hiragana" as "hiragana" | "katakana", currentFilter: stableFilter } },
        )
        await waitFor(() => expect(resolvers.length).toBeGreaterThan(0))
        await resolveWord(0, "saku")

        const stringifySpy = spyOn(JSON, "stringify")
        const sortSpy = spyOn(Array.prototype, "sort")
        try {
            for (const value of ["s", "sa", "sak", "saku", "sak", "sa"]) {
                act(() => result.current.setUserInput(value))
            }
            expect(stringifySpy).toHaveBeenCalledTimes(0)
            expect(sortSpy).toHaveBeenCalledTimes(0)

            rerender({ mode: "katakana", currentFilter: { selectedGroups: ["c", "a"], minLength: 1, maxLength: 6 } })
            expect(stringifySpy.mock.calls.length).toBeGreaterThan(0)
            expect(sortSpy.mock.calls.length).toBeGreaterThan(0)
            expect(resolvers.length).toBeGreaterThan(1)
        } finally {
            stringifySpy.mockRestore()
            sortSpy.mockRestore()
        }
    })
})
