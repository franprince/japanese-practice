import { describe, expect, it } from "bun:test"
import { render, screen } from "@testing-library/react"
import { OptionStateIndicator } from "../index"
import { KanjiOptionCard } from "@/components/kanji/kanji-option-card"
import { I18nProvider } from "@/lib/i18n"
import type { KanjiEntry } from "@/lib/japanese/kanji"

const sampleKanji: KanjiEntry = {
  char: "日",
  reading: "にち",
  meaning_en: "day",
  meaning_es: "día",
  jlpt: "jlpt-n5",
}

describe("OptionStateIndicator", () => {
  const t = (key: string) => (key === "correct" ? "Correct!" : key === "incorrect" ? "Incorrect" : key)

  it("renders Check icon with aria-hidden and localized sr-only text for correct state", () => {
    const { container } = render(<OptionStateIndicator state="correct" t={t as never} />)
    const svg = container.querySelector("svg")
    expect(svg).not.toBeNull()
    expect(svg).toHaveAttribute("aria-hidden", "true")
    expect(screen.getByText("(Correct!)")).toHaveClass("sr-only")
  })

  it("renders X icon with aria-hidden and localized sr-only text for wrong state", () => {
    const { container } = render(<OptionStateIndicator state="wrong" t={t as never} />)
    const svg = container.querySelector("svg")
    expect(svg).not.toBeNull()
    expect(svg).toHaveAttribute("aria-hidden", "true")
    expect(screen.getByText("(Incorrect)")).toHaveClass("sr-only")
  })
})

describe("KanjiOptionCard accessibility cues", () => {
  it("sets aria-pressed and renders OptionStateIndicator when revealed as correct", () => {
    render(
      <I18nProvider initialLang="en">
        <KanjiOptionCard
          kanji={sampleKanji}
          difficulty="easy"
          language="en"
          isSelected={true}
          isCorrect={true}
          isRevealed={true}
          onClick={() => {}}
          disabled={true}
        />
      </I18nProvider>,
    )

    const button = screen.getByRole("button")
    expect(button).toHaveAttribute("aria-pressed", "true")
    expect(button).toHaveAttribute("data-result", "correct")
    expect(button.querySelector("svg[aria-hidden='true']")).not.toBeNull()
    expect(screen.getByText("(Correct!)")).toHaveClass("sr-only")
  })

  it("sets aria-pressed and renders wrong indicator when revealed as wrong selected", () => {
    render(
      <I18nProvider initialLang="en">
        <KanjiOptionCard
          kanji={sampleKanji}
          difficulty="easy"
          language="en"
          isSelected={true}
          isCorrect={false}
          isRevealed={true}
          onClick={() => {}}
          disabled={true}
        />
      </I18nProvider>,
    )

    const button = screen.getByRole("button")
    expect(button).toHaveAttribute("aria-pressed", "true")
    expect(button).toHaveAttribute("data-result", "wrong")
    expect(button.querySelector("svg[aria-hidden='true']")).not.toBeNull()
    expect(screen.getByText("(Incorrect)")).toHaveClass("sr-only")
  })

  it("omits indicator on unselected wrong options while keeping aria-pressed false", () => {
    render(
      <I18nProvider initialLang="en">
        <KanjiOptionCard
          kanji={sampleKanji}
          difficulty="easy"
          language="en"
          isSelected={false}
          isCorrect={false}
          isRevealed={true}
          onClick={() => {}}
          disabled={true}
        />
      </I18nProvider>,
    )

    const button = screen.getByRole("button")
    expect(button).toHaveAttribute("aria-pressed", "false")
    expect(button).toHaveAttribute("data-result", "other")
    expect(button.querySelector("svg[aria-hidden='true']")).toBeNull()
  })
})
