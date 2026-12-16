import { describe, expect, it, mock } from "bun:test"
import { fireEvent, render, screen } from "@testing-library/react"
import { I18nProvider } from "@/lib/i18n"
import type { DateQuestion } from "@/lib/japanese/dates"
import { DateGameCard } from "./date-game-card"

const latinWeekday: DateQuestion = {
  display: "Lunes",
  displayName: "Lunes",
  displayNumber: "2",
  answer: "げつようび",
  romaji: "getsuyoubi",
  kanji: "月曜日",
}

const japaneseWeekday: DateQuestion = {
  display: "月曜日",
  displayName: "月曜日",
  displayNumber: "2",
  answer: "げつようび",
  romaji: "getsuyoubi",
  kanji: "月曜日",
}

describe("DateGameCard", () => {
  for (const mode of ["months", "week_days"] as const) {
    it(`renders visible localized text and matching aria-label in ${mode} mode`, () => {
      const { getByRole } = render(
        <I18nProvider initialLang="en">
          <DateGameCard mode={mode} sessionId={1} onSessionEvent={() => {}} />
        </I18nProvider>
      )
      const toggle = getByRole("button", { name: "Show Number" })
      expect(toggle.textContent).toContain("Show Number")
      expect(toggle.getAttribute("aria-label")).toBe("Show Number")
      expect(toggle.getAttribute("aria-pressed")).toBe("false")

      fireEvent.click(toggle)
      expect(toggle.textContent).toContain("Show Number")
      expect(toggle.getAttribute("aria-label")).toBe("Show Number")
      expect(toggle.getAttribute("aria-pressed")).toBe("true")
    })
  }

  it("renders Latin weekday prompts without lang=ja or genko-cell splitting and shows visible toggle label", () => {
    render(
      <I18nProvider initialLang="es">
        <DateGameCard
          mode="week_days"
          sessionId={1}
          onSessionEvent={mock()}
          reviewQuestions={[latinWeekday]}
        />
      </I18nProvider>
    )

    const display = screen.getByTestId("question-display")
    expect(display.textContent).toBe("Lunes")
    expect(display.getAttribute("lang")).toBeNull()
    expect(display.querySelectorAll(".genko-cell")).toHaveLength(0)

    const toggle = screen.getByRole("button", { name: "Mostrar Número" })
    expect(toggle.textContent).toContain("Mostrar Número")

    fireEvent.click(toggle)
    expect(screen.getByTestId("question-display").textContent).toBe("2")
    expect(screen.getByRole("button", { name: "Mostrar Número" }).textContent).toContain("Mostrar Número")
  })

  it("preserves lang=ja and genko-cell boxes when the displayed prompt is Japanese", () => {
    render(
      <I18nProvider initialLang="ja">
        <DateGameCard
          mode="week_days"
          sessionId={1}
          onSessionEvent={mock()}
          reviewQuestions={[japaneseWeekday]}
        />
      </I18nProvider>
    )

    const display = screen.getByTestId("question-display")
    expect(display.getAttribute("lang")).toBe("ja")
    expect(display.querySelectorAll(".genko-cell")).toHaveLength(3)
  })
})
