import { afterEach, describe, expect, it } from "bun:test"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { I18nProvider } from "@/lib/i18n"
import { StudyBridgeBar } from "../components/StudyBridgeBar"
import { EntryCard } from "../components/WordCard"
import { KanjiDetails } from "../components/KanjiSheet"
import { readReviewDeck } from "@/lib/review-deck"
import type { Word } from "../lib/dictionary"

afterEach(() => {
  cleanup()
  localStorage.clear()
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
    expect(screen.getByText("Review Deck · 0 saved")).toBeTruthy()

    const saveBtn = screen.getByRole("button", { name: "Save to review" })
    expect(saveBtn.getAttribute("aria-pressed")).toBe("false")
    fireEvent.click(saveBtn)

    expect(screen.getByRole("button", { name: "Remove from review" }).getAttribute("aria-pressed")).toBe("true")
    expect(screen.getByText("Review Deck · 1 saved")).toBeTruthy()
    expect(screen.getByRole("link", { name: "Practice words (1)" }).getAttribute("href")).toBe("/words?review=1")
    expect(readReviewDeck("words")).toHaveLength(1)
  })

  it("toggles Save to review on KanjiDetails and surfaces Practice saved kanji link", () => {
    render(
      <I18nProvider initialLang="en">
        <StudyBridgeBar fromModule="kanji" />
        <KanjiDetails char="私" onKanji={() => {}} />
      </I18nProvider>,
    )

    expect(screen.getByRole("link", { name: /Back to Kanji Practice/i }).getAttribute("href")).toBe("/kanji")
    expect(screen.queryByRole("link", { name: /Practice saved kanji/i })).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Save to review" }))

    expect(screen.getByText("Saved to review")).toBeTruthy()
    expect(screen.getByRole("link", { name: /Practice saved kanji/i }).getAttribute("href")).toBe("/kanji?review=1")
    expect(screen.getByRole("link", { name: "Practice kanji (1)" }).getAttribute("href")).toBe("/kanji?review=1")
    expect(readReviewDeck("kanji")).toHaveLength(1)
  })
})
