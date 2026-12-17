import { afterEach, describe, expect, it, spyOn } from "bun:test"
import { renderHook, waitFor } from "@testing-library/react"
import { renderToString } from "react-dom/server"
import { useDateGame } from "../use-date-game"
import { useKanjiGame, type InitialKanjiQuestion } from "../use-kanji-game"
import { useNumberGame } from "../use-number-game"
import * as kanjiLib from "@/lib/japanese/kanji"
import type { KanjiEntry } from "@/types/japanese"
import type { TranslationKey } from "@/lib/i18n"

const t = (key: TranslationKey) => key
const noop = () => {}

let randomSpy: ReturnType<typeof spyOn> | undefined
const stubRandom = (value: number) => {
    randomSpy?.mockRestore()
    randomSpy = spyOn(Math, "random").mockReturnValue(value)
}
afterEach(() => {
    randomSpy?.mockRestore()
    randomSpy = undefined
})

function NumberQuestion() {
    return <span>{useNumberGame({ difficulty: "expert", mode: "arabicToKanji", sessionId: 1, onSessionEvent: noop }).currentNumber}</span>
}

function DateQuestion() {
    return <span>{useDateGame({ mode: "full", t, sessionId: 1, onSessionEvent: noop }).question?.romaji}</span>
}

describe("first question after hydration", () => {
    it("keeps the server-rendered number fixed but draws a fresh one on the client", () => {
        stubRandom(0.1)
        const serverFirst = renderToString(<NumberQuestion />)
        stubRandom(0.9)
        expect(renderToString(<NumberQuestion />)).toBe(serverFirst)

        const firstVisit = renderHook(() => useNumberGame({ difficulty: "expert", mode: "arabicToKanji", sessionId: 1, onSessionEvent: noop }))
        stubRandom(0.1)
        const secondVisit = renderHook(() => useNumberGame({ difficulty: "expert", mode: "arabicToKanji", sessionId: 1, onSessionEvent: noop }))
        expect(firstVisit.result.current.currentNumber).not.toBe(secondVisit.result.current.currentNumber)
    })

    it("keeps the server-rendered date fixed but draws a fresh one on the client", () => {
        stubRandom(0.1)
        const serverFirst = renderToString(<DateQuestion />)
        stubRandom(0.9)
        expect(renderToString(<DateQuestion />)).toBe(serverFirst)

        const firstVisit = renderHook(() => useDateGame({ mode: "full", t, sessionId: 1, onSessionEvent: noop }))
        stubRandom(0.1)
        const secondVisit = renderHook(() => useDateGame({ mode: "full", t, sessionId: 1, onSessionEvent: noop }))
        expect(firstVisit.result.current.question?.romaji).not.toBe(secondVisit.result.current.question?.romaji)
    })

    it("replaces the server-rendered kanji with a random one from the same set", async () => {
        const entries: KanjiEntry[] = ["日", "月", "火", "水", "木", "金", "土", "山"].map(char => ({ char, reading: char }))
        const initialEasyQuestion: InitialKanjiQuestion = {
            currentKanji: entries[0]!,
            options: entries.slice(1, 4),
        }
        const loadSpy = spyOn(kanjiLib, "loadKanjiByLevels").mockResolvedValue(entries)
        stubRandom(0.99)
        const { result, unmount } = renderHook(() => useKanjiGame({ difficulty: "easy", sessionId: 1, onSessionEvent: noop, initialEasyQuestion }))
        try {
            await waitFor(() => expect(result.current.currentKanji?.char).not.toBe("日"))
            const kanji = result.current.currentKanji
            expect(kanji).not.toBeNull()
            expect(kanji!.char).not.toBe("日")
            expect(entries).toContain(kanji!)
            expect(result.current.options.map(option => option.char)).toContain(kanji!.char)
        } finally {
            unmount()
            loadSpy.mockRestore()
        }
    })
})
