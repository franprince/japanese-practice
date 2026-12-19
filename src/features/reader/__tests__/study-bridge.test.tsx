import { Profiler } from "react"
import { afterAll, afterEach, beforeAll, describe, expect, it } from "bun:test"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { I18nProvider } from "@/lib/i18n"
import { StudyBridgeBar } from "../components/StudyBridgeBar"
import { EntryCard, SegmentCard } from "../components/WordCard"
import { KanjiDetails } from "../components/KanjiSheet"
import { evaluateWordAnswer } from "@/lib/japanese/words"
import { readReviewDeck, REVIEW_DECK_EVENT } from "@/lib/review-deck"
import type { Segment } from "../lib/analyze"
import * as dictionary from "../lib/dictionary"
import type { Word } from "../lib/dictionary"
import { vi } from "./vi"

beforeAll(() => {
  vi.spyOn(dictionary, "getKanji").mockImplementation((char) => char === "私" ? {
    char, meanings: ["I", "private"], onyomi: ["シ"], kunyomi: ["わたし"], strokeCount: 7, grade: 6, jlpt: "N4",
  } : undefined)
})

afterEach(() => {
  cleanup()
  localStorage.clear()
})

afterAll(() => {
  vi.restoreAllMocks()
})

const sampleWord: Word = {
  id: 1,
  kanji: ["図書館"],
  kana: ["としょかん"],
  common: true,
  jlpt: "N5",
  senses: [{ pos: ["noun"], glosses: ["library"], notes: [] }],
}

describe("Text Analyzer study bridge & review deck toggles", () => {
  it("toggles Save to review on EntryCard and updates StudyBridgeBar counts immediately", () => {
    render(
      <I18nProvider initialLang="en">
        <StudyBridgeBar fromModule="words" />
        <EntryCard word={sampleWord} onKanji={() => {}} />
      </I18nProvider>,
    )

    expect(screen.getByRole("link", { name: /Back to Words Practice/i }).getAttribute("href")).toBe("/words")
    expect(screen.queryByText("Review Deck · 0")).toBeNull()

    const saveBtn = screen.getByRole("button", { name: "Save to review" })
    expect(saveBtn.getAttribute("aria-pressed")).toBe("false")
    expect(saveBtn.getAttribute("title")).toBe("Save to review")
    fireEvent.click(saveBtn)

    expect(saveBtn.getAttribute("aria-pressed")).toBe("true")
    expect(screen.getByRole("button", { name: "Remove from review" })).toBe(saveBtn)
    expect(saveBtn.getAttribute("title")).toBe("Remove from review")
    expect(screen.getByText("Review Deck · 1")).toBeTruthy()
    expect(screen.getByRole("link", { name: "Practice words (1)" }).getAttribute("href")).toBe("/words?review=1")
    expect(readReviewDeck("words")).toHaveLength(1)
  })

  it("omits the empty Review Deck counter when StudyBridgeBar is opened from Kanji Practice", () => {
    render(
      <I18nProvider initialLang="en">
        <StudyBridgeBar fromModule="kanji" />
      </I18nProvider>,
    )

    expect(screen.getByRole("link", { name: /Back to Kanji Practice/i }).getAttribute("href")).toBe("/kanji")
    expect(screen.queryByText("Review Deck · 0")).toBeNull()
    expect(screen.queryByRole("link", { name: /Practice words/i })).toBeNull()
    expect(screen.queryByRole("link", { name: /Practice kanji/i })).toBeNull()
  })

  it("toggles Save to review on KanjiDetails and surfaces Practice saved kanji link", () => {
    render(
      <I18nProvider initialLang="en">
        <StudyBridgeBar fromModule="kanji" />
        <KanjiDetails char="私" onKanji={() => {}} onClose={() => {}} />
      </I18nProvider>,
    )

    expect(screen.getByRole("link", { name: /Back to Kanji Practice/i }).getAttribute("href")).toBe("/kanji")
    expect(screen.queryByText("Review Deck · 0")).toBeNull()
    expect(screen.queryByRole("link", { name: /Practice saved kanji/i })).toBeNull()

    const saveBtn = screen.getByRole("button", { name: "Save to review" })
    const closeBtn = screen.getByRole("button", { name: "Close" })
    expect(saveBtn.parentElement).not.toBe(closeBtn.parentElement)
    expect(saveBtn.getAttribute("aria-pressed")).toBe("false")

    fireEvent.click(saveBtn)

    expect(saveBtn.getAttribute("aria-pressed")).toBe("true")
    expect(screen.getByRole("button", { name: "Remove from review" })).toBe(saveBtn)
    expect(screen.getByRole("link", { name: /Practice saved kanji/i }).getAttribute("href")).toBe("/kanji?review=1")
    expect(screen.getByRole("link", { name: "Practice kanji (1)" }).getAttribute("href")).toBe("/kanji?review=1")
    expect(readReviewDeck("kanji")).toHaveLength(1)

    fireEvent.click(saveBtn)

    expect(saveBtn.getAttribute("aria-pressed")).toBe("false")
    expect(screen.getByRole("button", { name: "Save to review" })).toBe(saveBtn)
    expect(screen.queryByText("Review Deck · 0")).toBeNull()
    expect(readReviewDeck("kanji")).toHaveLength(0)
  })

  it("switches localized save and remove labels in Spanish and Japanese on EntryCard and KanjiDetails", async () => {
    const cases = [
      { lang: "es" as const, save: "Guardar para repasar", remove: "Quitar del repaso" },
      { lang: "ja" as const, save: "復習に保存", remove: "復習から削除" },
    ]

    for (const { lang, save, remove } of cases) {
      cleanup()
      localStorage.clear()
      render(
        <I18nProvider initialLang={lang}>
          <EntryCard word={sampleWord} onKanji={() => {}} />
          <KanjiDetails char="私" onKanji={() => {}} />
        </I18nProvider>,
      )

      const buttons = await screen.findAllByRole("button", { name: save })
      expect(buttons).toHaveLength(2)
      const [wordSaveBtn, kanjiSaveBtn] = buttons as [HTMLElement, HTMLElement]
      expect(wordSaveBtn.getAttribute("aria-pressed")).toBe("false")
      expect(wordSaveBtn.getAttribute("title")).toBe(save)
      expect(kanjiSaveBtn.getAttribute("aria-pressed")).toBe("false")

      fireEvent.click(wordSaveBtn)
      fireEvent.click(kanjiSaveBtn)

      const removeButtons = screen.getAllByRole("button", { name: remove })
      expect(removeButtons).toHaveLength(2)
      expect(wordSaveBtn.getAttribute("aria-pressed")).toBe("true")
      expect(wordSaveBtn.getAttribute("title")).toBe(remove)
      expect(kanjiSaveBtn.getAttribute("aria-pressed")).toBe("true")

      fireEvent.click(wordSaveBtn)
      fireEvent.click(kanjiSaveBtn)

      expect(screen.getAllByRole("button", { name: save })).toHaveLength(2)
      expect(wordSaveBtn.getAttribute("aria-pressed")).toBe("false")
      expect(wordSaveBtn.getAttribute("title")).toBe(save)
      expect(kanjiSaveBtn.getAttribute("aria-pressed")).toBe("false")
    }
  })

  it("stores contextual particle romaji (wa, e, o) from SegmentCard and passes guess-mode grading", () => {
    const particles: Array<{ kana: string; romaji: string; rawRomaji: string; gloss: string }> = [
      { kana: "は", romaji: "wa", rawRomaji: "ha", gloss: "topic marker" },
      { kana: "へ", romaji: "e", rawRomaji: "he", gloss: "direction marker" },
      { kana: "を", romaji: "o", rawRomaji: "wo", gloss: "object marker" },
    ]

    for (const [index, particle] of particles.entries()) {
      cleanup()
      localStorage.clear()
      const segment: Segment = {
        index,
        type: "word",
        surface: particle.kana,
        reading: particle.kana,
        romaji: particle.romaji,
        base: particle.kana,
        posLabel: "particle",
        furigana: [{ text: particle.kana }],
        entries: [
          {
            id: 200 + index,
            kanji: [],
            kana: [particle.kana],
            common: true,
            jlpt: "N5",
            senses: [{ pos: ["particle"], glosses: [particle.gloss], notes: [] }],
          },
        ],
        parts: [],
      }

      render(
        <I18nProvider initialLang="en">
          <SegmentCard segment={segment} onKanji={() => {}} />
        </I18nProvider>,
      )

      const saveBtn = screen.getByRole("button", { name: "Save to review" })
      fireEvent.click(saveBtn)
      expect(screen.getByRole("button", { name: "Remove from review" })).toBe(saveBtn)

      const deck = readReviewDeck("words")
      expect(deck).toHaveLength(1)
      const savedWord = deck[0]!.question.word!
      expect(savedWord.kana).toBe(particle.kana)
      expect(savedWord.romaji).toBe(particle.romaji)

      const guessCorrect = evaluateWordAnswer(savedWord, particle.romaji, "guess")
      expect("isCorrect" in guessCorrect && guessCorrect.isCorrect).toBe(true)

      const guessRaw = evaluateWordAnswer(savedWord, particle.rawRomaji, "guess")
      expect("isCorrect" in guessRaw && guessRaw.isCorrect).toBe(false)
    }
  })

  it("keeps dictionary-form kana and romaji when saving a conjugated verb from SegmentCard", () => {
    const segment: Segment = {
      index: 0,
      type: "word",
      surface: "食べました",
      reading: "たべました",
      romaji: "tabemashita",
      base: "食べる",
      posLabel: "verb",
      furigana: [{ text: "食", rt: "た" }, { text: "べました" }],
      entries: [
        {
          id: 300,
          kanji: ["食べる"],
          kana: ["たべる"],
          common: true,
          jlpt: "N5",
          senses: [{ pos: ["ichidan verb"], glosses: ["to eat"], notes: [] }],
        },
      ],
      parts: [
        { surface: "食べ", base: "食べる" },
        { surface: "まし", base: "ます", note: "polite" },
        { surface: "た", base: "た", note: "past" },
      ],
    }

    render(
      <I18nProvider initialLang="en">
        <SegmentCard segment={segment} onKanji={() => {}} />
      </I18nProvider>,
    )

    fireEvent.click(screen.getByRole("button", { name: "Save to review" }))

    const deck = readReviewDeck("words")
    expect(deck).toHaveLength(1)
    expect(deck[0]!.question.word).toMatchObject({
      kana: "たべる",
      kanji: "食べる",
      romaji: "taberu",
    })
  })

  it("hides Save to review for a kanji the dictionary does not know", () => {
    render(
      <I18nProvider initialLang="en">
        <KanjiDetails char="龘" onKanji={() => {}} />
      </I18nProvider>,
    )

    expect(screen.queryByRole("button", { name: "Save to review" })).toBeNull()
  })

  it("offers no Save to review for a word without a kana reading", () => {
    render(
      <I18nProvider initialLang="en">
        <EntryCard word={{ ...sampleWord, kana: ["ABC"] }} onKanji={() => {}} />
      </I18nProvider>,
    )

    expect(screen.queryByRole("button", { name: "Save to review" })).toBeNull()
  })

  it("shares one window listener hub across many EntryCards and re-renders only the toggled card", () => {
    const words: Word[] = Array.from({ length: 40 }, (_, i) => ({
      id: 100 + i,
      kanji: [`詞${i}`],
      kana: [`ことば${"あ".repeat(i + 1)}`],
      common: true,
      jlpt: "N5",
      senses: [{ pos: ["noun"], glosses: [`word ${i}`], notes: [] }],
    }))
    const onKanji = () => {}

    const updatesByCard = new Map<string, number>()
    const onRender = (id: string, phase: "mount" | "update" | "nested-update") => {
      if (phase !== "mount") {
        updatesByCard.set(id, (updatesByCard.get(id) ?? 0) + 1)
      }
    }

    const { rerender } = render(<I18nProvider initialLang="en">{null}</I18nProvider>)

    const addSpy = vi.spyOn(window, "addEventListener")
    const removeSpy = vi.spyOn(window, "removeEventListener")
    const isDeckEvent = (type: string) => type === "storage" || type === REVIEW_DECK_EVENT

    rerender(
      <I18nProvider initialLang="en">
        {words.map((word) => (
          <Profiler key={word.id} id={`card-${word.id}`} onRender={onRender}>
            <EntryCard word={word} onKanji={onKanji} />
          </Profiler>
        ))}
      </I18nProvider>,
    )

    const attachedOnMount = addSpy.mock.calls.filter(([type]) => isDeckEvent(String(type)))
    expect(attachedOnMount).toHaveLength(2)

    let getItemCalls = 0
    const realStorage = window.localStorage
    const storageDescriptor = Object.getOwnPropertyDescriptor(window, "localStorage")
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: new Proxy(realStorage, {
        get(target, prop, receiver) {
          if (prop === "getItem") {
            return (key: string) => {
              getItemCalls++
              return target.getItem(key)
            }
          }
          const value = Reflect.get(target, prop, receiver)
          return typeof value === "function" ? value.bind(target) : value
        },
      }),
    })

    let keySetRebuilds = 0
    const OriginalSet = globalThis.Set
    globalThis.Set = class TrackedSet<T> extends OriginalSet<T> {
      constructor(iterable?: Iterable<T> | null) {
        super(iterable)
        if (Array.isArray(iterable) && iterable.some((v) => typeof v === "string" && v.startsWith("hiragana:"))) {
          keySetRebuilds++
        }
      }
    } as SetConstructor

    const saveButtons = screen.getAllByRole("button", { name: "Save to review" })
    expect(saveButtons).toHaveLength(40)

    try {
      fireEvent.click(saveButtons[0]!)
    } finally {
      globalThis.Set = OriginalSet
      if (storageDescriptor) {
        Object.defineProperty(window, "localStorage", storageDescriptor)
      }
    }

    expect(saveButtons[0]!.getAttribute("aria-pressed")).toBe("true")
    expect(saveButtons[1]!.getAttribute("aria-pressed")).toBe("false")
    expect(Array.from(updatesByCard.entries())).toEqual([["card-100", 1]])
    expect(keySetRebuilds).toBe(1)
    // 2 reads inside toggleReviewItem/saveReviewItem + 1 read inside the shared hub handler
    expect(getItemCalls).toBe(3)

    rerender(<I18nProvider initialLang="en">{null}</I18nProvider>)

    const detachedOnUnmount = removeSpy.mock.calls.filter(([type]) => isDeckEvent(String(type)))
    expect(detachedOnUnmount).toHaveLength(2)
    addSpy.mockRestore()
    removeSpy.mockRestore()

    // Clearing localStorage while unmounted must be picked up on the next mount
    localStorage.clear()
    rerender(
      <I18nProvider initialLang="en">
        <EntryCard word={words[0]!} onKanji={onKanji} />
      </I18nProvider>,
    )
    expect(screen.getByRole("button", { name: "Save to review" }).getAttribute("aria-pressed")).toBe("false")
  })
})
