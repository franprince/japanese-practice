import { afterEach, describe, expect, it, mock } from "bun:test"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { I18nProvider, DEFAULT_LANG } from "@/lib/i18n"
import { LangText } from "@/components/ui/lang-text"
import { ResultDisplay } from "@/components/game/primitives"
import { GameSelectorCard } from "@/components/game-selector-card"
import { NumberPad } from "@/components/numbers/number-pad"
import { DateGameCard } from "@/components/dates/date-game-card"
import { NumberGameCard } from "@/components/numbers/number-game-card"
import { KanjiOptionCard } from "@/components/kanji/kanji-option-card"
import { KanjiGameCard } from "@/components/kanji/kanji-game-card"
import { numberPadKeysArabic, numberPadKeysKanji } from "@/lib/japanese/numbers"
import type { KanjiEntry } from "@/lib/japanese/kanji"
import type { DateQuestion } from "@/lib/japanese/dates"

afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe("DEFAULT_LANG and LangText", () => {
  it("exports DEFAULT_LANG as es", () => {
    expect(DEFAULT_LANG).toBe("es")
  })

  it("applies lang when provided and omits it when undefined", () => {
    const { container } = render(
      <div>
        <LangText lang="en">practice notebook</LangText>
        <LangText lang="ja">日本語</LangText>
        <LangText>plain</LangText>
      </div>,
    )
    const spans = container.querySelectorAll("span")
    expect(spans[0]).toHaveAttribute("lang", "en")
    expect(spans[1]).toHaveAttribute("lang", "ja")
    expect(spans[2]).not.toHaveAttribute("lang")
  })
})

describe("ResultDisplay language attributes", () => {
  const t = (key: string) => key

  it("tags expectedAnswer and userAnswer when language props are provided", () => {
    render(
      <ResultDisplay
        isCorrect={false}
        expectedAnswer="げつようび"
        expectedAnswerLang="ja"
        userAnswer="かようび"
        userAnswerLang="ja"
        t={t as never}
      />,
    )
    expect(screen.getByText("げつようび")).toHaveAttribute("lang", "ja")
    expect(screen.getByText("かようび")).toHaveAttribute("lang", "ja")
  })

  it("omits lang attributes when language props are omitted or userAnswer is empty/dash", () => {
    render(
      <ResultDisplay
        isCorrect={false}
        expectedAnswer="24"
        userAnswer="—"
        userAnswerLang="ja"
        t={t as never}
      />,
    )
    expect(screen.getByText("24")).not.toHaveAttribute("lang")
    expect(screen.getByText("—")).not.toHaveAttribute("lang")
  })
})

describe("GameSelectorCard language attributes", () => {
  it("only tags Japanese example parts and omits lang on romaji and digits", () => {
    render(
      <div>
        <GameSelectorCard
          index={1}
          title="Words"
          description="Practice kana"
          href="/words"
          icon="あ"
          examplePrompt="ねこ"
          examplePromptLang="ja"
          exampleAnswer="neko"
        />
        <GameSelectorCard
          index={2}
          title="Numbers"
          description="Practice numbers"
          href="/numbers"
          icon="一"
          examplePrompt="24"
          exampleAnswer="二十四"
          exampleAnswerLang="ja"
        />
      </div>,
    )
    expect(screen.getByText("ねこ")).toHaveAttribute("lang", "ja")
    expect(screen.getByText("neko")).not.toHaveAttribute("lang")
    expect(screen.getByText("24")).not.toHaveAttribute("lang")
    expect(screen.getByText("二十四")).toHaveAttribute("lang", "ja")
  })
})

describe("NumberPad and NumberGameCard language attributes", () => {
  const padEvents = { onKeyPress: mock(), onDelete: mock(), onClear: mock(), onSubmit: mock() }

  it("tags kanji keys with lang='ja' and omits lang on Arabic keys", () => {
    const { container, rerender } = render(
      <I18nProvider initialLang="es">
        <NumberPad {...padEvents} shuffleNumbers={false} keys={numberPadKeysKanji} />
      </I18nProvider>,
    )
    const kanjiButtons = Array.from(container.querySelectorAll("#number-pad button"))
    expect(kanjiButtons.length).toBe(numberPadKeysKanji.length)
    for (const button of kanjiButtons) {
      expect(button).toHaveAttribute("lang", "ja")
    }

    rerender(
      <I18nProvider initialLang="es">
        <NumberPad {...padEvents} shuffleNumbers={false} keys={numberPadKeysArabic} />
      </I18nProvider>,
    )
    const arabicButtons = Array.from(container.querySelectorAll("#number-pad button"))
    expect(arabicButtons.length).toBe(numberPadKeysArabic.length)
    for (const button of arabicButtons) {
      expect(button).not.toHaveAttribute("lang")
    }
  })

  it("passes appropriate keyLang and ResultDisplay lang props from NumberGameCard", () => {
    const onSessionEvent = mock()
    const { container, rerender } = render(
      <I18nProvider initialLang="es">
        <NumberGameCard difficulty="easy" mode="arabicToKanji" sessionId={1} onSessionEvent={onSessionEvent} reviewQuestions={[4]} />
      </I18nProvider>,
    )
    expect(container.querySelector("#number-pad button")).toHaveAttribute("lang", "ja")
    fireEvent.click(screen.getByRole("button", { name: "四" }))
    fireEvent.click(screen.getByRole("button", { name: /Comprobar/i }))
    expect(screen.getByRole("status").querySelector("p")).toHaveAttribute("lang", "ja")
    expect(container.querySelector(".result-user")).toHaveAttribute("lang", "ja")

    rerender(
      <I18nProvider initialLang="es">
        <NumberGameCard difficulty="easy" mode="kanjiToArabic" sessionId={2} onSessionEvent={onSessionEvent} reviewQuestions={[4]} />
      </I18nProvider>,
    )
    const arabicPadButtons = Array.from(container.querySelectorAll("#number-pad button"))
    expect(arabicPadButtons.length).toBeGreaterThan(0)
    for (const button of arabicPadButtons) {
      expect(button).not.toHaveAttribute("lang")
    }
    fireEvent.click(screen.getByRole("button", { name: "4" }))
    fireEvent.click(screen.getByRole("button", { name: /Comprobar/i }))
    expect(screen.getByRole("status").querySelector("p")).not.toHaveAttribute("lang")
    expect(container.querySelector(".result-user")).not.toHaveAttribute("lang")
  })
})

describe("DateGameCard language attributes", () => {
  const spanishWeekDay: DateQuestion = {
    display: "Domingo",
    displayName: "Domingo",
    displayNumber: "1",
    answer: "にちようび",
    romaji: "nichiyoubi",
    kanji: "日曜日",
  }

  const japaneseWeekDay: DateQuestion = {
    display: "日曜日",
    displayName: "日曜日",
    displayNumber: "1",
    answer: "にちようび",
    romaji: "nichiyoubi",
    kanji: "日曜日",
  }

  it("omits lang='ja' on Spanish/English prompts and tags Japanese expectedAnswer in ResultDisplay", () => {
    render(
      <I18nProvider initialLang="es">
        <DateGameCard mode="week_days" sessionId={1} onSessionEvent={mock()} reviewQuestions={[spanishWeekDay]} />
      </I18nProvider>,
    )
    const prompt = screen.getByTestId("question-display")
    expect(prompt).toHaveTextContent("Domingo")
    expect(prompt).not.toHaveAttribute("lang")
    expect(prompt.querySelectorAll(".genko-cell").length).toBe(0)

    const input = screen.getByRole("textbox")
    fireEvent.change(input, { target: { value: "nichiyoubi" } })
    fireEvent.click(screen.getByRole("button", { name: /Comprobar/i }))

    expect(screen.getByText("にちようび")).toHaveAttribute("lang", "ja")
    expect(screen.getByText("nichiyoubi", { selector: ".result-user" })).not.toHaveAttribute("lang")
  })

  it("preserves lang='ja' and genko yoshi squares for Japanese date prompts", () => {
    render(
      <I18nProvider initialLang="ja">
        <DateGameCard mode="week_days" sessionId={1} onSessionEvent={mock()} reviewQuestions={[japaneseWeekDay]} />
      </I18nProvider>,
    )
    const prompt = screen.getByTestId("question-display")
    expect(prompt).toHaveAttribute("lang", "ja")
    expect(prompt.querySelectorAll(".genko-cell").length).toBe(3)
  })
})

describe("KanjiOptionCard and KanjiGameCard fallback meaning language attributes", () => {
  const kanjiWithEs: KanjiEntry = {
    char: "水",
    reading: "みず",
    meaning_en: "water",
    meaning_es: "agua",
    jlpt: "jlpt-n5",
  }
  const kanjiEnOnly: KanjiEntry = {
    char: "嵐",
    reading: "あらし",
    meaning_en: "storm",
    jlpt: "jlpt-n1",
  }

  it("tags English fallback meanings with lang='en' in Spanish and Japanese pages", () => {
    const { rerender } = render(
      <I18nProvider initialLang="es">
        <KanjiOptionCard
          kanji={kanjiEnOnly}
          difficulty="easy"
          language="es"
          isSelected={false}
          isCorrect={null}
          isRevealed={false}
          onClick={mock()}
          disabled={false}
        />
      </I18nProvider>,
    )
    expect(screen.getByText("storm")).toHaveAttribute("lang", "en")

    rerender(
      <I18nProvider initialLang="es">
        <KanjiOptionCard
          kanji={kanjiWithEs}
          difficulty="easy"
          language="es"
          isSelected={false}
          isCorrect={null}
          isRevealed={false}
          onClick={mock()}
          disabled={false}
        />
      </I18nProvider>,
    )
    expect(screen.getByText("agua")).not.toHaveAttribute("lang")

    rerender(
      <I18nProvider initialLang="ja">
        <KanjiOptionCard
          kanji={kanjiWithEs}
          difficulty="easy"
          language="ja"
          isSelected={false}
          isCorrect={null}
          isRevealed={false}
          onClick={mock()}
          disabled={false}
        />
      </I18nProvider>,
    )
    expect(screen.getByText("water")).toHaveAttribute("lang", "en")

    rerender(
      <I18nProvider initialLang="en">
        <KanjiOptionCard
          kanji={kanjiEnOnly}
          difficulty="easy"
          language="en"
          isSelected={false}
          isCorrect={null}
          isRevealed={false}
          onClick={mock()}
          disabled={false}
        />
      </I18nProvider>,
    )
    expect(screen.getByText("storm")).not.toHaveAttribute("lang")
  })

  it("tags fallback meanings in KanjiGameCard ResultDisplay when active language is not English", () => {
    const { container } = render(
      <I18nProvider initialLang="es">
        <KanjiGameCard difficulty="easy" sessionId={1} onSessionEvent={mock()} reviewQuestions={[kanjiEnOnly]} />
      </I18nProvider>,
    )
    const optionButton = container.querySelector("#kanji-options button") as HTMLButtonElement | null
    if (optionButton) {
      fireEvent.click(optionButton)
      const status = screen.getByRole("status")
      expect(status.querySelector("p")).toHaveAttribute("lang", "en")
    }
  })
})
