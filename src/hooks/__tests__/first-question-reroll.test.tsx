import { afterEach, describe, expect, it, spyOn } from "bun:test"
import { renderHook } from "@testing-library/react"
import { renderToString } from "react-dom/server"
import { useDateGame } from "../use-date-game"
import { useKanjiGame, type InitialKanjiEasyData } from "../use-kanji-game"
import { useNumberGame } from "../use-number-game"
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
    const game = useNumberGame({ difficulty: "expert", mode: "arabicToKanji", sessionId: 1, onSessionEvent: noop })
    return <span data-ready={String(game.isReady)}>{game.questionText}</span>
}

function DateQuestion() {
    const game = useDateGame({ mode: "full", t, sessionId: 1, onSessionEvent: noop })
    return <span data-ready={String(Boolean(game.question))}>{game.question?.romaji ?? ""}</span>
}

function KanjiQuestion({ initialEasyData }: { initialEasyData: InitialKanjiEasyData }) {
    const game = useKanjiGame({ difficulty: "easy", sessionId: 1, onSessionEvent: noop, initialEasyData })
    return <span data-ready={String(Boolean(game.currentKanji))}>{game.currentKanji?.char ?? ""}</span>
}

describe("first question after hydration", () => {
    it("withholds the number on SSR and draws a single random one on the client", () => {
        stubRandom(0.1)
        const serverHtml = renderToString(<NumberQuestion />)
        expect(serverHtml).toContain('data-ready="false"')
        expect(serverHtml).toContain("><")

        stubRandom(0.9)
        expect(renderToString(<NumberQuestion />)).toBe(serverHtml)

        const firstVisit = renderHook(() => useNumberGame({ difficulty: "expert", mode: "arabicToKanji", sessionId: 1, onSessionEvent: noop }))
        expect(firstVisit.result.current.isReady).toBe(true)
        stubRandom(0.1)
        const secondVisit = renderHook(() => useNumberGame({ difficulty: "expert", mode: "arabicToKanji", sessionId: 1, onSessionEvent: noop }))
        expect(secondVisit.result.current.isReady).toBe(true)
        expect(firstVisit.result.current.currentNumber).not.toBe(secondVisit.result.current.currentNumber)
    })

    it("withholds the date on SSR and draws a single random one on the client", () => {
        stubRandom(0.1)
        const serverHtml = renderToString(<DateQuestion />)
        expect(serverHtml).toContain('data-ready="false"')
        expect(serverHtml).toContain("><")

        stubRandom(0.9)
        expect(renderToString(<DateQuestion />)).toBe(serverHtml)

        const firstVisit = renderHook(() => useDateGame({ mode: "full", t, sessionId: 1, onSessionEvent: noop }))
        expect(firstVisit.result.current.question).not.toBeNull()
        stubRandom(0.1)
        const secondVisit = renderHook(() => useDateGame({ mode: "full", t, sessionId: 1, onSessionEvent: noop }))
        expect(secondVisit.result.current.question).not.toBeNull()
        expect(firstVisit.result.current.question?.romaji).not.toBe(secondVisit.result.current.question?.romaji)
    })

    it("withholds the kanji on SSR and draws one random question from preloaded entries on the client", () => {
        const entries: KanjiEntry[] = ["日", "月", "火", "水", "木", "金", "土", "山"].map(char => ({ char, reading: char }))
        const initialEasyData: InitialKanjiEasyData = { entries }

        const serverHtml = renderToString(<KanjiQuestion initialEasyData={initialEasyData} />)
        expect(serverHtml).toContain('data-ready="false"')
        expect(serverHtml).toContain("><")

        stubRandom(0.99)
        const { result } = renderHook(() => useKanjiGame({ difficulty: "easy", sessionId: 1, onSessionEvent: noop, initialEasyData }))
        const kanji = result.current.currentKanji
        expect(kanji).not.toBeNull()
        expect(entries).toContain(kanji!)
        expect(result.current.options.map(option => option.char)).toContain(kanji!.char)
    })
})
