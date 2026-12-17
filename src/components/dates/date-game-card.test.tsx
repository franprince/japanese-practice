import { afterEach, describe, expect, it, mock } from "bun:test"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { I18nProvider } from "@/lib/i18n"
import type { DateQuestion } from "@/lib/japanese/dates"
import { DateGameCard } from "./date-game-card"

afterEach(() => {
  cleanup()
})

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

const aprilMonth: Record<"en" | "es" | "ja", DateQuestion> = {
  en: {
    display: "April",
    displayName: "April",
    displayNumber: "4",
    answer: "しがつ",
    romaji: "shigatsu",
    kanji: "四月",
  },
  es: {
    display: "Abril",
    displayName: "Abril",
    displayNumber: "4",
    answer: "しがつ",
    romaji: "shigatsu",
    kanji: "四月",
  },
  ja: {
    display: "4月",
    displayName: "4月",
    displayNumber: "4",
    answer: "しがつ",
    romaji: "shigatsu",
    kanji: "四月",
  },
}

describe("DateGameCard", () => {
  const localeCases = [
    { lang: "en", showNumber: "Show Number", showName: "Show Name", prompt: "Write the month reading" },
    { lang: "es", showNumber: "Mostrar Número", showName: "Mostrar Nombre", prompt: "Escribe la lectura del mes" },
    { lang: "ja", showNumber: "数字を表示", showName: "名前を表示", prompt: "月の読み方を書いてください" },
  ] as const

  for (const { lang, showNumber, showName, prompt } of localeCases) {
    it(`toggles between month name and number with matching labels and prompt copy in ${lang}`, async () => {
      render(
        <I18nProvider initialLang={lang}>
          <DateGameCard
            mode="months"
            sessionId={1}
            onSessionEvent={mock()}
            reviewQuestions={[aprilMonth[lang]]}
          />
        </I18nProvider>
      )

      expect(await screen.findByText(prompt)).toBeTruthy()
      expect(screen.getByTestId("question-display").textContent).toBe(aprilMonth[lang].displayName)

      const toggle = screen.getByRole("button", { name: showNumber })
      expect(toggle.textContent).toContain(showNumber)
      expect(toggle.getAttribute("aria-label")).toBe(showNumber)
      expect(toggle.getAttribute("title")).toBe(showNumber)
      expect(toggle.hasAttribute("aria-pressed")).toBe(false)

      fireEvent.click(toggle)
      expect(screen.getByTestId("question-display").textContent).toBe("4")
      expect(toggle.textContent).toContain(showName)
      expect(toggle.getAttribute("aria-label")).toBe(showName)
      expect(toggle.getAttribute("title")).toBe(showName)
      expect(toggle.hasAttribute("aria-pressed")).toBe(false)

      fireEvent.click(toggle)
      expect(screen.getByTestId("question-display").textContent).toBe(aprilMonth[lang].displayName)
      expect(toggle.textContent).toContain(showNumber)
      expect(toggle.getAttribute("aria-label")).toBe(showNumber)
      expect(toggle.getAttribute("title")).toBe(showNumber)
      expect(toggle.hasAttribute("aria-pressed")).toBe(false)
    })
  }

  it("hides the numeric toggle in week_days mode and renders Latin weekday displayName without lang=ja or genko-cell splitting", () => {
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

    expect(screen.queryByRole("button", { name: "Mostrar Número" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Mostrar Nombre" })).toBeNull()
  })

  it("hides the numeric toggle in full mode", () => {
    render(
      <I18nProvider initialLang="en">
        <DateGameCard mode="full" sessionId={1} onSessionEvent={mock()} />
      </I18nProvider>
    )

    expect(screen.queryByRole("button", { name: "Show Number" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Show Name" })).toBeNull()
  })

  it("resets numeric toggle state when switching from months to week_days or full and back", () => {
    const onSessionEvent = mock()
    const { rerender } = render(
      <I18nProvider initialLang="en">
        <DateGameCard
          mode="months"
          sessionId={1}
          onSessionEvent={onSessionEvent}
          reviewQuestions={[aprilMonth.en]}
        />
      </I18nProvider>
    )

    fireEvent.click(screen.getByRole("button", { name: "Show Number" }))
    expect(screen.getByTestId("question-display").textContent).toBe("4")
    expect(screen.getByRole("button", { name: "Show Name" })).toBeTruthy()

    rerender(
      <I18nProvider initialLang="en">
        <DateGameCard
          mode="week_days"
          sessionId={1}
          onSessionEvent={onSessionEvent}
          reviewQuestions={[latinWeekday]}
        />
      </I18nProvider>
    )

    expect(screen.getByTestId("question-display").textContent).toBe("Lunes")
    expect(screen.queryByRole("button", { name: "Show Number" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Show Name" })).toBeNull()

    rerender(
      <I18nProvider initialLang="en">
        <DateGameCard
          mode="months"
          sessionId={1}
          onSessionEvent={onSessionEvent}
          reviewQuestions={[aprilMonth.en]}
        />
      </I18nProvider>
    )

    expect(screen.getByTestId("question-display").textContent).toBe("April")
    const toggle = screen.getByRole("button", { name: "Show Number" })
      expect(toggle.hasAttribute("aria-pressed")).toBe(false)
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

  it.each([
    {
      name: "1st of the month (ついたち)",
      question: {
        display: "1",
        displayName: "1",
        displayNumber: "1",
        answer: "ついたち",
        romaji: "tsuitachi",
        kanji: "一日",
      } satisfies DateQuestion,
    },
    {
      name: "20th of the month (はつか)",
      question: {
        display: "20",
        displayName: "20",
        displayNumber: "20",
        answer: "はつか",
        romaji: "hatsuka",
        kanji: "二十日",
      } satisfies DateQuestion,
    },
  ])("renders SpeakButton inside ResultDisplay and speaks irregular hiragana for $name", ({ question }) => {
    const cancel = mock()
    const spoken: string[] = []
    const speak = mock((utterance: { text: string }) => {
      spoken.push(utterance.text)
    })
    const originalSpeechDescriptor = Object.getOwnPropertyDescriptor(window, "speechSynthesis")
    const originalUtteranceDescriptor = Object.getOwnPropertyDescriptor(globalThis, "SpeechSynthesisUtterance")

    class FakeUtterance {
      text: string
      lang = ""
      rate = 1
      constructor(text: string) {
        this.text = text
      }
    }

    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      writable: true,
      enumerable: true,
      value: {
        cancel,
        speak,
        getVoices: () => [{ lang: "ja-JP", name: "Japanese" }],
        addEventListener: mock(),
        removeEventListener: mock(),
      },
    })
    Object.defineProperty(globalThis, "SpeechSynthesisUtterance", {
      configurable: true,
      writable: true,
      enumerable: true,
      value: FakeUtterance,
    })

    try {
      const { container } = render(
        <I18nProvider initialLang="en">
          <DateGameCard
            mode="full"
            sessionId={1}
            onSessionEvent={mock()}
            reviewQuestions={[question]}
          />
        </I18nProvider>,
      )

      fireEvent.change(screen.getByRole("textbox"), { target: { value: question.romaji } })
      fireEvent.click(screen.getByRole("button", { name: /Check/i }))

      const resultSheet = container.querySelector(".result-sheet")
      expect(resultSheet).not.toBeNull()
      const listenButton = screen.getByRole("button", { name: "Listen" })
      expect(resultSheet!.contains(listenButton)).toBe(true)
      expect(listenButton).toBeEnabled()

      fireEvent.click(listenButton)
      expect(spoken).toEqual([question.answer])
    } finally {
      if (originalSpeechDescriptor) {
        Object.defineProperty(window, "speechSynthesis", originalSpeechDescriptor)
      } else {
        delete (window as unknown as Record<string, unknown>).speechSynthesis
      }
      if (originalUtteranceDescriptor) {
        Object.defineProperty(globalThis, "SpeechSynthesisUtterance", originalUtteranceDescriptor)
      } else {
        delete (globalThis as unknown as Record<string, unknown>).SpeechSynthesisUtterance
      }
    }
  })
})
