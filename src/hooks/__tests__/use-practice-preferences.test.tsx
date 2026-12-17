import { afterEach, describe, expect, it } from "bun:test"
import { act, renderHook } from "@testing-library/react"
import { usePracticePreferences } from "../use-practice-preferences"
import { beginnerSettings, practiceKey, type WordsPracticeSettings } from "@/lib/practice-preferences"

const customWordsSettings: WordsPracticeSettings = {
    version: 1,
    playMode: "session",
    targetCount: 20,
    mode: "katakana",
    gameType: "characters",
    filter: { selectedGroups: ["k-vowels"], minLength: 2, maxLength: 5 },
}

afterEach(() => localStorage.clear())

describe("usePracticePreferences", () => {
    it("uses initialOverride in memory without overwriting localStorage by default", () => {
        const key = practiceKey("words")
        localStorage.setItem(key, JSON.stringify(customWordsSettings))

        const { result } = renderHook(() => usePracticePreferences("words", beginnerSettings))

        expect(result.current[0]).toEqual(beginnerSettings)
        expect(localStorage.getItem(key)).toBe(JSON.stringify(customWordsSettings))
        expect(localStorage.getItem("practice-last")).toBe("words")
    })

    it("persists initialOverride to localStorage when persistOverride is true", () => {
        const key = practiceKey("words")
        localStorage.setItem(key, JSON.stringify(customWordsSettings))

        const { result } = renderHook(() => usePracticePreferences("words", beginnerSettings, true))

        expect(result.current[0]).toEqual(beginnerSettings)
        expect(localStorage.getItem(key)).toBe(JSON.stringify(beginnerSettings))
    })

    it("persists explicitly saved settings during an ephemeral override session", () => {
        const key = practiceKey("words")
        localStorage.setItem(key, JSON.stringify(customWordsSettings))

        const { result } = renderHook(() => usePracticePreferences("words", beginnerSettings))
        const nextSettings: WordsPracticeSettings = {
            ...beginnerSettings,
            targetCount: 15,
            mode: "both",
        }

        act(() => result.current[1](nextSettings))

        expect(result.current[0]).toEqual(nextSettings)
        expect(localStorage.getItem(key)).toBe(JSON.stringify(nextSettings))
    })

    it("does not apply stored settings when hasAnswered is already true", () => {
        const key = practiceKey("words")
        localStorage.setItem(key, JSON.stringify(customWordsSettings))

        const { result } = renderHook(() => usePracticePreferences("words", undefined, false, { hasAnswered: true }))

        expect(result.current[0]).toEqual(expect.objectContaining({ mode: "hiragana", targetCount: 10 }))
    })

    it("reconciles stored settings once and ignores later cross-tab storage events", () => {
        const key = practiceKey("words")
        localStorage.setItem(key, JSON.stringify(customWordsSettings))

        const { result } = renderHook(() => usePracticePreferences("words"))
        expect(result.current[0]).toEqual(customWordsSettings)

        const otherTabSettings: WordsPracticeSettings = { ...customWordsSettings, mode: "both", targetCount: 5 }
        act(() => {
            localStorage.setItem(key, JSON.stringify(otherTabSettings))
            window.dispatchEvent(new StorageEvent("storage", { key, newValue: JSON.stringify(otherTabSettings) }))
        })

        expect(result.current[0]).toEqual(customWordsSettings)
    })
})
