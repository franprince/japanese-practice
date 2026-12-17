import { afterAll, afterEach, beforeAll, describe, expect, it } from "bun:test"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { I18nProvider } from "@/lib/i18n"
import { StudyBridgeBar } from "../components/StudyBridgeBar"
import { EntryCard } from "../components/WordCard"
import { KanjiDetails } from "../components/KanjiSheet"
import { readReviewDeck } from "@/lib/review-deck"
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
})
