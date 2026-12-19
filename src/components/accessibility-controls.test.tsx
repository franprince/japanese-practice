import { afterEach, describe, expect, it, mock } from "bun:test"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { I18nProvider, type Language } from "@/lib/i18n"
import { ThemeProvider } from "@/lib/theme"
import { DateGameCard } from "@/components/dates/date-game-card"
import { DateModeSelector } from "@/components/dates/date-mode-selector"
import { KanjiDifficultySelector } from "@/components/kanji/kanji-difficulty-selector"
import { DifficultySelector } from "@/components/numbers/difficulty-selector"
import { LanguageSwitcher } from "@/components/language-switcher"
import { ThemeSwitcher } from "@/components/theme-switcher"

const wrap = (children: React.ReactNode, lang: Language = "en") => (
  <ThemeProvider>
    <I18nProvider initialLang={lang}>{children}</I18nProvider>
  </ThemeProvider>
)

afterEach(() => {
  localStorage.clear()
})

describe("Accessible practice controls", () => {
  it("labels the DateGameCard toggle with the action it performs, without a conflicting pressed state", () => {
    render(wrap(<DateGameCard mode="months" sessionId={1} onSessionEvent={mock()} />))

    const toggle = screen.getByRole("button", { name: "Show Number" })
    expect(toggle).toHaveAttribute("type", "button")
    expect(toggle).not.toHaveAttribute("aria-pressed")

    fireEvent.click(toggle)
    expect(screen.getByRole("button", { name: "Show Name" })).toBe(toggle)
    expect(toggle).not.toHaveAttribute("aria-pressed")
  })

  it("exposes theme control purpose and active theme name on ThemeSwitcher trigger", () => {
    render(wrap(<ThemeSwitcher />))
    const trigger = screen.getByRole("button", { name: "Theme: Notebook" })
    expect(trigger).toBeTruthy()
    expect(trigger).toHaveAttribute("aria-haspopup", "dialog")
    expect(trigger).toHaveAttribute("aria-expanded", "false")
    expect(trigger).not.toHaveAttribute("aria-controls")

    fireEvent.click(trigger)
    const dialog = screen.getByRole("dialog", { name: "Theme" })
    expect(dialog.id).toBeTruthy()
    expect(trigger).toHaveAttribute("aria-expanded", "true")
    expect(trigger).toHaveAttribute("aria-controls", dialog.id)

    fireEvent.keyDown(dialog, { key: "Escape" })
    expect(screen.queryByRole("dialog", { name: "Theme" })).toBeNull()
    expect(trigger).toHaveAttribute("aria-expanded", "false")
    expect(trigger).not.toHaveAttribute("aria-controls")
  })

  it("exposes radiogroup semantics, group label, and code-prefixed full language names on LanguageSwitcher", async () => {
    const cases: {
      lang: Language
      groupName: string
      expected: { code: string; name: string; checked: boolean; tabIndex: string }[]
    }[] = [
      {
        lang: "en",
        groupName: "Language",
        expected: [
          { code: "EN", name: "EN (English)", checked: true, tabIndex: "0" },
          { code: "JA", name: "JA (Japanese)", checked: false, tabIndex: "-1" },
          { code: "ES", name: "ES (Spanish)", checked: false, tabIndex: "-1" },
        ],
      },
      {
        lang: "es",
        groupName: "Idioma",
        expected: [
          { code: "EN", name: "EN (Inglés)", checked: false, tabIndex: "-1" },
          { code: "JA", name: "JA (Japonés)", checked: false, tabIndex: "-1" },
          { code: "ES", name: "ES (Español)", checked: true, tabIndex: "0" },
        ],
      },
      {
        lang: "ja",
        groupName: "言語",
        expected: [
          { code: "EN", name: "EN (英語)", checked: false, tabIndex: "-1" },
          { code: "JA", name: "JA (日本語)", checked: true, tabIndex: "0" },
          { code: "ES", name: "ES (スペイン語)", checked: false, tabIndex: "-1" },
        ],
      },
    ]

    for (const { lang, groupName, expected } of cases) {
      render(wrap(<LanguageSwitcher />, lang))
      expect(await screen.findByRole("radiogroup", { name: groupName })).toBeTruthy()

      for (const { code, name, checked, tabIndex } of expected) {
        const radio = await screen.findByRole("radio", { name })
        expect(radio).toHaveAttribute("aria-checked", String(checked))
        expect(radio).toHaveAttribute("tabindex", tabIndex)
        expect(radio.textContent).toBe(code)
        expect(radio.getAttribute("aria-label")?.startsWith(code)).toBe(true)
      }

      cleanup()
      localStorage.clear()
    }
  })

  it("migrates DateModeSelector, KanjiDifficultySelector, and numbers DifficultySelector to radiogroup", () => {
    const onDateMode = mock()
    const onKanjiDiff = mock()
    const onNumDiff = mock()

    render(
      wrap(
        <>
          <DateModeSelector mode="months" onModeChange={onDateMode} />
          <KanjiDifficultySelector difficulty="medium" onDifficultyChange={onKanjiDiff} />
          <DifficultySelector difficulty="hard" onDifficultyChange={onNumDiff} />
        </>,
      ),
    )

    expect(screen.getByRole("radiogroup", { name: "Mode" })).toBeTruthy()
    expect(screen.getAllByRole("radiogroup", { name: "Select Difficulty" })).toHaveLength(2)

    const monthsRadio = screen.getByRole("radio", { name: "Months" })
    expect(monthsRadio).toHaveAttribute("aria-checked", "true")
    monthsRadio.focus()
    fireEvent.keyDown(monthsRadio, { key: "ArrowRight" })
    expect(onDateMode).toHaveBeenCalledWith("full")

    const kanjiMedium = screen.getByRole("radio", { name: /Medium.*N5–N3/ })
    expect(kanjiMedium).toHaveAttribute("aria-checked", "true")
    kanjiMedium.focus()
    fireEvent.keyDown(kanjiMedium, { key: "ArrowRight" })
    expect(onKanjiDiff).toHaveBeenCalledWith("hard")

    const numHard = screen.getByRole("radio", { name: /Hard.*1-999/ })
    expect(numHard).toHaveAttribute("aria-checked", "true")
    numHard.focus()
    fireEvent.keyDown(numHard, { key: "ArrowRight" })
    expect(onNumDiff).toHaveBeenCalledWith("expert")
  })

  it("renders the active difficulty hint below KanjiDifficultySelector", () => {
    const onChange = mock()
    const { rerender } = render(wrap(<KanjiDifficultySelector difficulty="easy" onDifficultyChange={onChange} />))
    expect(screen.getByText("Reading + Romaji + Meaning")).toBeTruthy()

    rerender(wrap(<KanjiDifficultySelector difficulty="medium" onDifficultyChange={onChange} />))
    expect(screen.getByText("Reading + Meaning")).toBeTruthy()

    rerender(wrap(<KanjiDifficultySelector difficulty="hard" onDifficultyChange={onChange} />))
    const hint = screen.getByText("Reading only")
    expect(hint.id).toBeTruthy()
    expect(screen.getByRole("radiogroup").getAttribute("aria-describedby")).toBe(hint.id)
  })
})
