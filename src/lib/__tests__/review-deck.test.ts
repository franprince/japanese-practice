import { afterEach, describe, expect, it, spyOn } from "bun:test"
import {
  clearReviewDeck,
  extractFirstKanji,
  hasReviewItem,
  MAX_REVIEW_DECK_ITEMS,
  parseReviewDeck,
  readReviewDeck,
  removeReviewItem,
  reviewDeckKey,
  saveReviewItem,
  toggleReviewItem,
} from "../review-deck"
import { createKanjiReviewEntry, createWordReviewQuestion } from "../review-deck-analyzer"
import type { WordQuestion } from "@/lib/japanese/words"
import type { KanjiEntry } from "@/types/japanese"

afterEach(() => {
  localStorage.clear()
})

const wordQuestion = (kana: string, romaji: string, kanji?: string): WordQuestion => ({
  word: { kana, romaji, type: "hiragana", groups: [], kanji },
  options: null,
})

const kanjiEntry = (char: string, reading = "ひ", meaning_en = "sun"): KanjiEntry => ({
  char,
  reading,
  meaning_en,
  jlpt: "jlpt-n5",
})

describe("review-deck storage", () => {
  it("persists, deduplicates, toggles, and removes word and kanji items", () => {
    const q1 = wordQuestion("としょかん", "toshokan", "図書館")
    saveReviewItem("words", q1, "saved", 100)
    saveReviewItem("words", q1, "missed", 200)

    const words = readReviewDeck("words")
    expect(words).toHaveLength(1)
    expect(words[0]!.source).toBe("saved")
    expect(hasReviewItem("words", q1)).toBe(true)

    const toggledOff = toggleReviewItem("words", q1, "saved")
    expect(toggledOff.saved).toBe(false)
    expect(readReviewDeck("words")).toHaveLength(0)

    const k1 = kanjiEntry("私", "わたし", "private, I")
    saveReviewItem("kanji", k1, "saved", 300)
    expect(hasReviewItem("kanji", k1)).toBe(true)
    removeReviewItem("kanji", k1)
    expect(readReviewDeck("kanji")).toHaveLength(0)
  })

  it("removes only missed items when asked to clear mastered misses", () => {
    const saved = wordQuestion("としょかん", "toshokan", "図書館")
    const missed = wordQuestion("つき", "tsuki", "月")
    saveReviewItem("words", saved, "saved", 100)
    saveReviewItem("words", missed, "missed", 200)

    removeReviewItem("words", saved, "missed")
    removeReviewItem("words", missed, "missed")

    expect(readReviewDeck("words").map((item) => item.question)).toEqual([saved])
  })

  it("caps stored review deck items at MAX_REVIEW_DECK_ITEMS (100)", () => {
    for (let i = 0; i < MAX_REVIEW_DECK_ITEMS + 15; i++) {
      saveReviewItem("kanji", kanjiEntry(`漢${i}`, `かん${i}`), "missed", i)
    }
    const items = readReviewDeck("kanji")
    expect(items).toHaveLength(MAX_REVIEW_DECK_ITEMS)
    // Most recent items stay at the front
    expect(items[0]!.key).toBe(`漢${MAX_REVIEW_DECK_ITEMS + 14}`)
  })

  it("evicts missed items before manually saved ones when the deck is full", () => {
    for (let i = 0; i < 10; i++) {
      saveReviewItem("kanji", kanjiEntry(`保${i}`), "saved", i)
    }
    for (let i = 0; i < MAX_REVIEW_DECK_ITEMS + 20; i++) {
      saveReviewItem("kanji", kanjiEntry(`誤${i}`), "missed", 100 + i)
    }
    const items = readReviewDeck("kanji")
    expect(items).toHaveLength(MAX_REVIEW_DECK_ITEMS)
    expect(items.filter((item) => item.source === "saved").map((item) => item.key).sort()).toEqual(
      Array.from({ length: 10 }, (_, i) => `保${i}`).sort(),
    )
    expect(items[0]!.key).toBe(`誤${MAX_REVIEW_DECK_ITEMS + 19}`)
    expect(items.some((item) => item.key === "誤0")).toBe(false)
  })

  it("keeps a saved item saved when it is later missed", () => {
    const entry = kanjiEntry("私")
    saveReviewItem("kanji", entry, "saved", 1)
    saveReviewItem("kanji", entry, "missed", 2)
    expect(readReviewDeck("kanji")[0]).toMatchObject({ key: "私", source: "saved", addedAt: 2 })
  })

  it("validates versioned payloads and falls back gracefully on malformed or unavailable storage", () => {
    expect(parseReviewDeck("words", "not-json")).toEqual([])
    expect(parseReviewDeck("words", JSON.stringify({ version: 2, items: [] }))).toEqual([])
    expect(parseReviewDeck("words", JSON.stringify({
      version: 1,
      items: [
        { key: "bad", source: "saved", addedAt: 1, question: { word: { kana: "" } } },
        {
          key: "hiragana:わたし:私",
          source: "saved",
          addedAt: 2,
          question: wordQuestion("わたし", "watashi", "私"),
        },
      ],
    }))).toHaveLength(1)

    const getSpy = spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage blocked")
    })
    try {
      expect(readReviewDeck("words")).toEqual([])
    } finally {
      getSpy.mockRestore()
    }
  })

  it("clears a deck cleanly", () => {
    saveReviewItem("kanji", kanjiEntry("日"), "saved")
    expect(localStorage.getItem(reviewDeckKey("kanji"))).not.toBeNull()
    clearReviewDeck("kanji")
    expect(readReviewDeck("kanji")).toEqual([])
  })
})

describe("analyzer review item builders", () => {
  it("builds a playable WordQuestion with ASCII romaji", () => {
    const q = createWordReviewQuestion({
      kana: "きのう",
      kanji: "昨日",
      meaning: "yesterday",
    })
    expect(q).not.toBeNull()
    expect(q!.word).toMatchObject({
      kana: "きのう",
      romaji: "kinou",
      type: "hiragana",
      kanji: "昨日",
      meaning: "yesterday",
    })
    expect(extractFirstKanji("図書館")).toBe("図")
    expect(extractFirstKanji("ひらがな")).toBeUndefined()
  })

  it("uses trimmed lowercased romaji override when provided and falls back to toRomaji when blank", () => {
    const particle = createWordReviewQuestion({
      kana: "は",
      meaning: "topic marker",
      romaji: " WA ",
    })
    expect(particle?.word).toMatchObject({
      kana: "は",
      romaji: "wa",
      type: "hiragana",
    })

    const blankOverride = createWordReviewQuestion({
      kana: "は",
      romaji: "   ",
    })
    expect(blankOverride?.word?.romaji).toBe("ha")
  })

  it("builds a playable KanjiEntry cleaning okurigana dots", () => {
    const entry = createKanjiReviewEntry({
      char: "読",
      meanings: ["read", "peruse"],
      kunyomi: ["よ.む"],
      onyomi: ["ドク"],
      jlpt: "N5",
    })
    expect(entry).toEqual({
      char: "読",
      meaning_en: "read, peruse",
      reading: "よむ",
      jlpt: "jlpt-n5",
    })
  })

  it("converts an onyomi-only reading to hiragana so review options share one script", () => {
    expect(createKanjiReviewEntry({ char: "員", meanings: ["member"], onyomi: ["イン"] })?.reading).toBe("いん")
  })
})
