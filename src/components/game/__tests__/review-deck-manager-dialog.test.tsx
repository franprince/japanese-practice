import { afterEach, describe, expect, it, mock } from "bun:test"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { I18nProvider, type Language } from "@/lib/i18n"
import { LiveAnnouncerProvider } from "@/components/ui/live-region"
import { readReviewDeck, saveReviewItem } from "@/lib/review-deck"
import type { WordQuestion } from "@/lib/japanese/words"
import type { KanjiEntry } from "@/types/japanese"
import { ReviewDeckManagerDialog } from "../review-deck-manager-dialog"

afterEach(() => {
  cleanup()
  localStorage.clear()
})

const word = (
  kana: string,
  romaji: string,
  meaning: string,
  meaningLang?: "en" | "es",
): WordQuestion => ({
  word: { kana, romaji, type: "hiragana", groups: [], meaning, ...(meaningLang ? { meaningLang } : {}) },
  options: null,
})

const kanji = (char: string, reading: string, meaning_en?: string, meaning_es?: string): KanjiEntry => ({
  char,
  reading,
  meaning_en,
  meaning_es,
  jlpt: "jlpt-n5",
})

function renderDialog({
  lang = "en",
  kind,
  onStartReview = mock(),
  onOpenChange = mock(),
}: {
  lang?: Language
  kind?: "words" | "kanji"
  onStartReview?: (kind: "words" | "kanji") => void
  onOpenChange?: (open: boolean) => void
} = {}) {
  return render(
    <I18nProvider initialLang={lang}>
      <LiveAnnouncerProvider>
        <ReviewDeckManagerDialog
          open
          onOpenChange={onOpenChange}
          kind={kind}
          onStartReview={onStartReview}
        />
      </LiveAnnouncerProvider>
    </I18nProvider>,
  )
}

describe("ReviewDeckManagerDialog", () => {
  it("displays Saved and Missed badges, filters items, and removes single items with announcement", () => {
    saveReviewItem("words", word("れんしゅう", "renshuu", "practice"), "saved", 1)
    saveReviewItem("words", word("こきゃく", "kokyaku", "customer"), "saved", 2)
    saveReviewItem("words", word("ぎゅう", "gyuu", "beef / cow"), "missed", 3)

    renderDialog({ kind: "words" })

    const dialog = screen.getByRole("dialog")
    expect(within(dialog).getByText("Review Deck · Words")).toBeTruthy()
    expect(within(dialog).getByText("3 items (2 saved · 1 missed)")).toBeTruthy()
    expect(within(dialog).getAllByText("Saved")).toHaveLength(2)
    expect(within(dialog).getAllByText("Missed")).toHaveLength(1)

    fireEvent.click(within(dialog).getByRole("button", { name: "Missed (1)" }))
    expect(within(dialog).getByText("ぎゅう")).toBeTruthy()
    expect(within(dialog).queryByText("れんしゅう")).toBeNull()

    fireEvent.click(within(dialog).getByRole("button", { name: "All (3)" }))
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove ぎゅう from review deck" }))

    expect(within(dialog).queryByText("ぎゅう")).toBeNull()
    expect(readReviewDeck("words")).toHaveLength(2)
    expect(screen.getByText("Removed from review")).toBeTruthy()
  })

  it("requires two-step inline confirmation before clearing the deck", () => {
    saveReviewItem("words", word("れんしゅう", "renshuu", "practice"), "saved", 1)
    saveReviewItem("words", word("ぎゅう", "gyuu", "beef / cow"), "missed", 2)

    renderDialog({ kind: "words" })
    const dialog = screen.getByRole("dialog")

    fireEvent.click(within(dialog).getByRole("button", { name: "Clear deck" }))
    expect(readReviewDeck("words")).toHaveLength(2)
    expect(within(dialog).getByText("Clear all 2 items?")).toBeTruthy()

    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }))
    expect(readReviewDeck("words")).toHaveLength(2)

    fireEvent.click(within(dialog).getByRole("button", { name: "Clear deck" }))
    fireEvent.click(within(dialog).getByRole("button", { name: "Yes, clear deck" }))

    expect(readReviewDeck("words")).toEqual([])
    expect(screen.getByText("Review deck cleared")).toBeTruthy()
  })

  it("supports switching between words and kanji decks with RadioOptionGroup keyboard navigation and distinct labels", () => {
    saveReviewItem("words", word("れんしゅう", "renshuu", "practice"), "saved", 1)
    saveReviewItem("kanji", kanji("水", "みず", "water", "agua"), "missed", 2)

    const onStartReview = mock()
    const onOpenChange = mock()
    renderDialog({ onStartReview, onOpenChange })

    const dialog = screen.getByRole("dialog")
    expect(within(dialog).getByRole("button", { name: "Close review deck" })).toBeTruthy()
    expect(within(dialog).getByRole("group", { name: "Filter by source" })).toBeTruthy()
    expect(within(dialog).queryByRole("tablist")).toBeNull()

    const deckGroup = within(dialog).getByRole("radiogroup", { name: "Deck type" })
    const wordsRadio = within(deckGroup).getByRole("radio", { name: "Words (1)" })
    const kanjiRadio = within(deckGroup).getByRole("radio", { name: "Kanji (1)" })

    expect(wordsRadio.getAttribute("aria-checked")).toBe("true")
    expect(wordsRadio.getAttribute("tabindex")).toBe("0")
    expect(kanjiRadio.getAttribute("aria-checked")).toBe("false")
    expect(kanjiRadio.getAttribute("tabindex")).toBe("-1")
    expect(within(dialog).getByText("れんしゅう")).toBeTruthy()

    wordsRadio.focus()
    fireEvent.keyDown(wordsRadio, { key: "ArrowRight" })
    expect(document.activeElement).toBe(kanjiRadio)
    expect(kanjiRadio.getAttribute("aria-checked")).toBe("true")
    expect(kanjiRadio.getAttribute("tabindex")).toBe("0")
    expect(wordsRadio.getAttribute("aria-checked")).toBe("false")
    expect(wordsRadio.getAttribute("tabindex")).toBe("-1")
    expect(within(dialog).getByText("水")).toBeTruthy()
    expect(within(dialog).getByText("water")).toBeTruthy()

    fireEvent.keyDown(kanjiRadio, { key: "ArrowLeft" })
    expect(document.activeElement).toBe(wordsRadio)
    expect(wordsRadio.getAttribute("aria-checked")).toBe("true")
    expect(within(dialog).getByText("れんしゅう")).toBeTruthy()

    fireEvent.click(kanjiRadio)
    expect(within(dialog).getByText("水")).toBeTruthy()
    expect(within(dialog).getByText("water")).toBeTruthy()

    fireEvent.click(within(dialog).getByRole("button", { name: "Review now (1)" }))
    expect(onStartReview).toHaveBeenCalledWith("kanji")
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("hides the deck-type radiogroup when kind is fixed while keeping filter and close labels", () => {
    saveReviewItem("words", word("れんしゅう", "renshuu", "practice"), "saved", 1)

    renderDialog({ kind: "words" })

    const dialog = screen.getByRole("dialog")
    expect(within(dialog).queryByRole("radiogroup")).toBeNull()
    expect(within(dialog).getByRole("group", { name: "Filter by source" })).toBeTruthy()
    expect(within(dialog).getByRole("button", { name: "Close review deck" })).toBeTruthy()
  })

  it("moves focus to the next row, previous row, All filter, and Close button when removing items", async () => {
    saveReviewItem("words", word("れんしゅう", "renshuu", "practice"), "saved", 1)
    saveReviewItem("words", word("こきゃく", "kokyaku", "customer"), "saved", 2)
    saveReviewItem("words", word("ぎゅう", "gyuu", "beef / cow"), "missed", 3)

    renderDialog({ kind: "words" })
    const dialog = screen.getByRole("dialog")

    // Removing the middle row focuses the next row's remove button
    const removeMiddle = within(dialog).getByRole("button", { name: "Remove こきゃく from review deck" })
    removeMiddle.focus()
    fireEvent.click(removeMiddle)

    await waitFor(() => {
      expect(document.activeElement === within(dialog).getByRole("button", { name: "Remove れんしゅう from review deck" })).toBe(true)
    })

    // Filter to Missed (1 item), remove it -> focus moves to All filter button because saved items remain
    fireEvent.click(within(dialog).getByRole("button", { name: "Missed (1)" }))
    const removeMissed = within(dialog).getByRole("button", { name: "Remove ぎゅう from review deck" })
    removeMissed.focus()
    fireEvent.click(removeMissed)

    await waitFor(() => {
      expect(document.activeElement === within(dialog).getByRole("button", { name: "All (1)" })).toBe(true)
    })

    // Switch back to All and remove the last remaining item -> focus moves to Close button
    fireEvent.click(within(dialog).getByRole("button", { name: "All (1)" }))
    const removeLast = within(dialog).getByRole("button", { name: "Remove れんしゅう from review deck" })
    removeLast.focus()
    fireEvent.click(removeLast)

    await waitFor(() => {
      expect(document.activeElement === within(dialog).getByRole("button", { name: "Close review deck" })).toBe(true)
    })
  })

  it("moves focus to the previous kanji row remove button when deleting the last kanji row", async () => {
    saveReviewItem("kanji", kanji("水", "みず", "water"), "saved", 1)
    saveReviewItem("kanji", kanji("火", "ひ", "fire"), "saved", 2)

    renderDialog({ kind: "kanji" })
    const dialog = screen.getByRole("dialog")

    // Newest item (火) renders first, oldest item (水) renders last
    const removeLast = within(dialog).getByRole("button", { name: "Remove 水 from review deck" })
    removeLast.focus()
    fireEvent.click(removeLast)

    await waitFor(() => {
      expect(document.activeElement === within(dialog).getByRole("button", { name: "Remove 火 from review deck" })).toBe(true)
    })
  })

  it("hands focus across Clear deck -> Cancel -> Clear deck -> Confirm clear -> Close", async () => {
    saveReviewItem("words", word("れんしゅう", "renshuu", "practice"), "saved", 1)

    renderDialog({ kind: "words" })
    const dialog = screen.getByRole("dialog")

    const clearBtn = within(dialog).getByRole("button", { name: "Clear deck" })
    clearBtn.focus()
    fireEvent.click(clearBtn)

    await waitFor(() => {
      expect(document.activeElement === within(dialog).getByRole("button", { name: "Cancel" })).toBe(true)
    })

    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }))

    await waitFor(() => {
      expect(document.activeElement === within(dialog).getByRole("button", { name: "Clear deck" })).toBe(true)
    })

    fireEvent.click(within(dialog).getByRole("button", { name: "Clear deck" }))
    await waitFor(() => {
      expect(document.activeElement === within(dialog).getByRole("button", { name: "Cancel" })).toBe(true)
    })

    fireEvent.click(within(dialog).getByRole("button", { name: "Yes, clear deck" }))

    await waitFor(() => {
      expect(document.activeElement === within(dialog).getByRole("button", { name: "Close review deck" })).toBe(true)
    })
    expect(screen.getByText("Review deck cleared")).toBeTruthy()
  })

  it("tags cross-language word meanings with LangText across es, ja, and en locales", () => {
    saveReviewItem("words", word("れんしゅう", "renshuu", "practice", "en"), "saved", 1)
    saveReviewItem("words", word("みず", "mizu", "agua", "es"), "saved", 2)
    saveReviewItem("words", word("ぎゅう", "gyuu", "beef / cow"), "missed", 3)

    const cases: Array<{
      uiLang: Language
      expected: Record<string, string | null>
    }> = [
      {
        uiLang: "es",
        expected: { practice: "en", agua: null, "beef / cow": null },
      },
      {
        uiLang: "ja",
        expected: { practice: "en", agua: "es", "beef / cow": "en" },
      },
      {
        uiLang: "en",
        expected: { practice: null, agua: "es", "beef / cow": null },
      },
    ]

    for (const { uiLang, expected } of cases) {
      const { unmount } = renderDialog({ kind: "words", lang: uiLang })
      const dialog = screen.getByRole("dialog")

      for (const [text, expectedLang] of Object.entries(expected)) {
        expect(within(dialog).getByText(text).getAttribute("lang")).toBe(expectedLang)
      }

      unmount()
    }
  })

  it("tags cross-language kanji meanings and fallback glosses with LangText across es, ja, and en locales", () => {
    saveReviewItem("kanji", kanji("水", "みず", "water", "agua"), "missed", 1)
    saveReviewItem("kanji", kanji("火", "ひ", "fire"), "saved", 2)
    saveReviewItem("kanji", kanji("木", "き", undefined, "árbol"), "missed", 3)
    saveReviewItem("kanji", kanji("空", "そら"), "saved", 4)

    const cases: Array<{
      uiLang: Language
      expected: Record<string, string | null>
    }> = [
      {
        uiLang: "es",
        expected: { agua: null, fire: "en", árbol: null },
      },
      {
        uiLang: "ja",
        expected: { water: "en", fire: "en", árbol: "es" },
      },
      {
        uiLang: "en",
        expected: { water: null, fire: null, árbol: "es" },
      },
    ]

    for (const { uiLang, expected } of cases) {
      const { unmount } = renderDialog({ kind: "kanji", lang: uiLang })
      const dialog = screen.getByRole("dialog")

      for (const [text, expectedLang] of Object.entries(expected)) {
        expect(within(dialog).getByText(text).getAttribute("lang")).toBe(expectedLang)
      }

      const emptyKanjiItem = within(dialog).getByText("空").closest("li")
      expect(emptyKanjiItem).toBeTruthy()
      expect(emptyKanjiItem?.querySelector("p")).toBeNull()

      unmount()
    }
  })
})
