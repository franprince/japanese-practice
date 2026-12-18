import { afterEach, describe, expect, it } from "bun:test"
import { act, renderHook } from "@testing-library/react"
import { useReviewDeck } from "../use-review-deck"
import { readReviewDeck } from "@/lib/review-deck"
import type { WordQuestion } from "@/lib/japanese/words"

afterEach(() => {
  localStorage.clear()
})

const wordQuestion = (kana: string, romaji: string, meaning?: string): WordQuestion => ({
  word: { kana, romaji, type: "hiragana", groups: [], meaning },
  options: null,
})

describe("useReviewDeck", () => {
  it("exposes full items metadata and clears the deck via clear()", () => {
    const { result } = renderHook(() => useReviewDeck("words"))
    const q1 = wordQuestion("れんしゅう", "renshuu", "practice")
    const q2 = wordQuestion("ぎゅう", "gyuu", "beef / cow")

    act(() => {
      result.current.save(q1, "saved")
      result.current.save(q2, "missed")
    })

    expect(result.current.count).toBe(2)
    expect(result.current.items).toHaveLength(2)
    expect(result.current.items.map((item) => ({ kana: item.question.word?.kana, source: item.source }))).toEqual([
      { kana: "ぎゅう", source: "missed" },
      { kana: "れんしゅう", source: "saved" },
    ])
    expect(typeof result.current.items[0]!.addedAt).toBe("number")

    act(() => {
      result.current.clear()
    })

    expect(result.current.count).toBe(0)
    expect(result.current.items).toEqual([])
    expect(readReviewDeck("words")).toEqual([])
  })
})
