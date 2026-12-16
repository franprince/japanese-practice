import { afterEach, describe, expect, it } from "bun:test"
import { render, screen, waitFor } from "@testing-library/react"
import { I18nProvider } from "@/lib/i18n"
import { StatsDisplay } from "../stats-display"

afterEach(() => localStorage.clear())

describe("StatsDisplay", () => {
  it("hides Japanese kanji prefixes in Japanese mode so labels are not duplicated", async () => {
    render(
      <I18nProvider initialLang="ja">
        <StatsDisplay score={12} streak={4} bestStreak={9} />
      </I18nProvider>
    )

    await waitFor(() => {
      expect(screen.getByTestId("stats-display")).toHaveTextContent("スコア")
    })

    const text = screen.getByTestId("stats-display").textContent ?? ""
    expect(text).toContain("スコア")
    expect(text).toContain("連続")
    expect(text).toContain("最高")
    expect(text).not.toContain("得点 ·")
    expect(text).not.toContain("連続 ·")
    expect(text).not.toContain("最高 ·")
  })

  it("shows Japanese kanji prefixes alongside localized labels in English and Spanish modes", () => {
    const { rerender } = render(
      <I18nProvider initialLang="en">
        <StatsDisplay score={5} streak={2} bestStreak={7} />
      </I18nProvider>
    )
    const enText = screen.getByTestId("stats-display").textContent ?? ""
    expect(enText).toContain("得点 ·Score")
    expect(enText).toContain("連続 ·Streak")
    expect(enText).toContain("最高 ·Best")

    rerender(
      <I18nProvider initialLang="es">
        <StatsDisplay score={5} streak={2} bestStreak={7} />
      </I18nProvider>
    )
    const esText = screen.getByTestId("stats-display").textContent ?? ""
    expect(esText).toContain("得点 ·Puntaje")
    expect(esText).toContain("連続 ·Racha")
    expect(esText).toContain("最高 ·Mejor")
  })
})
