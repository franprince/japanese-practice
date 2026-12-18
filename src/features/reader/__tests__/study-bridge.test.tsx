import { Profiler } from "react"
import { afterAll, afterEach, beforeAll, describe, expect, it } from "bun:test"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { I18nProvider } from "@/lib/i18n"
import { StudyBridgeBar } from "../components/StudyBridgeBar"
import { EntryCard } from "../components/WordCard"
import { KanjiDetails } from "../components/KanjiSheet"
import { readReviewDeck, REVIEW_DECK_EVENT } from "@/lib/review-deck"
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
    expect(screen.getByText("Review Deck · 0")).toBeTruthy()

    const saveBtn = screen.getByRole("button", { name: "Save to review" })
    expect(saveBtn.getAttribute("aria-pressed")).toBe("false")
    fireEvent.click(saveBtn)

    expect(saveBtn.getAttribute("aria-pressed")).toBe("true")
    expect(screen.getByRole("button", { name: "Save to review" })).toBe(saveBtn)
    expect(screen.getByText("Review Deck · 1")).toBeTruthy()
    expect(screen.getByRole("link", { name: "Practice words (1)" }).getAttribute("href")).toBe("/words?review=1")
    expect(readReviewDeck("words")).toHaveLength(1)
  })

  it("toggles Save to review on KanjiDetails and surfaces Practice saved kanji link", () => {
    render(
      <I18nProvider initialLang="en">
        <StudyBridgeBar fromModule="kanji" />
        <KanjiDetails char="私" onKanji={() => {}} onClose={() => {}} />
      </I18nProvider>,
    )

    expect(screen.getByRole("link", { name: /Back to Kanji Practice/i }).getAttribute("href")).toBe("/kanji")
    expect(screen.queryByRole("link", { name: /Practice saved kanji/i })).toBeNull()

    const saveBtn = screen.getByRole("button", { name: "Save to review" })
    const closeBtn = screen.getByRole("button", { name: "Close" })
    expect(saveBtn.parentElement).not.toBe(closeBtn.parentElement)
    expect(saveBtn.getAttribute("aria-pressed")).toBe("false")

    fireEvent.click(saveBtn)

    expect(saveBtn.getAttribute("aria-pressed")).toBe("true")
    expect(screen.getByRole("button", { name: "Saved to review" })).toBe(saveBtn)
    expect(screen.getByRole("link", { name: /Practice saved kanji/i }).getAttribute("href")).toBe("/kanji?review=1")
    expect(screen.getByRole("link", { name: "Practice kanji (1)" }).getAttribute("href")).toBe("/kanji?review=1")
    expect(readReviewDeck("kanji")).toHaveLength(1)

    fireEvent.click(saveBtn)

    expect(saveBtn.getAttribute("aria-pressed")).toBe("false")
    expect(screen.getByRole("button", { name: "Save to review" })).toBe(saveBtn)
    expect(readReviewDeck("kanji")).toHaveLength(0)
  })

  it("switches the localized save pill label in Spanish on KanjiDetails", () => {
    render(
      <I18nProvider initialLang="es">
        <KanjiDetails char="私" onKanji={() => {}} />
      </I18nProvider>,
    )

    const saveBtn = screen.getByRole("button", { name: "Guardar para repasar" })
    expect(saveBtn.getAttribute("aria-pressed")).toBe("false")

    fireEvent.click(saveBtn)

    expect(saveBtn.getAttribute("aria-pressed")).toBe("true")
    expect(screen.getByRole("button", { name: "Guardado para repasar" })).toBe(saveBtn)

    fireEvent.click(saveBtn)

    expect(saveBtn.getAttribute("aria-pressed")).toBe("false")
    expect(screen.getByRole("button", { name: "Guardar para repasar" })).toBe(saveBtn)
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
