import { afterEach, describe, expect, it, mock } from "bun:test"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { I18nProvider } from "@/lib/i18n"
import { NUMBERS_SHUFFLE_STORAGE_KEY } from "@/hooks/use-number-game"
import { NumberGameCard } from "./number-game-card"

afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe("NumberGameCard speech playback", () => {
  it.each([
    [300, "さんびゃく", "sanbyaku"],
    [600, "ろっぴゃく", "roppyaku"],
    [800, "はっぴゃく", "happyaku"],
    [3000, "さんぜん", "sanzen"],
    [8000, "はっせん", "hassen"],
    [38600, "さんまんはっせんろっぴゃく", "sanman hassen roppyaku"],
  ])("renders SpeakButton inside ResultDisplay and speaks phonetic hiragana for %i", (value, expectedKana, expectedRomaji) => {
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
          <NumberGameCard
            difficulty="expert"
            mode="kanjiToArabic"
            sessionId={1}
            onSessionEvent={mock()}
            reviewQuestions={[value]}
          />
        </I18nProvider>,
      )

      for (const digit of String(value)) {
        fireEvent.click(screen.getByRole("button", { name: digit }))
      }
      fireEvent.click(screen.getByRole("button", { name: /Check/i }))

      const resultSheet = container.querySelector(".result-sheet")
      expect(resultSheet).not.toBeNull()
      expect(resultSheet!.textContent).toContain(expectedRomaji)

      const listenButton = screen.getByRole("button", { name: "Listen" })
      expect(resultSheet!.contains(listenButton)).toBe(true)
      expect(listenButton).toBeEnabled()

      fireEvent.click(listenButton)
      expect(spoken).toEqual([expectedKana])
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

describe("NumberGameCard difficulty-scoped keypad", () => {
  it.each([
    ["easy", 10, ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十"]],
    ["medium", 10, ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十"]],
    ["hard", 11, ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "百"]],
    ["expert", 13, ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "百", "千", "万"]],
  ] as const)("renders %s difficulty with %i kanji keys in arabicToKanji mode and omits 〇", (difficulty, count, expected) => {
    localStorage.setItem(NUMBERS_SHUFFLE_STORAGE_KEY, "false")
    const { container } = render(
      <I18nProvider initialLang="en">
        <NumberGameCard
          difficulty={difficulty}
          mode="arabicToKanji"
          sessionId={1}
          onSessionEvent={mock()}
          reviewQuestions={[6]}
        />
      </I18nProvider>,
    )

    const keys = Array.from(container.querySelectorAll("#number-pad button")).map(button => button.textContent)
    expect(keys).toHaveLength(count)
    expect(keys).toEqual([...expected])
    expect(keys).not.toContain("〇")
  })

  it("keeps all 10 Arabic digit keys in kanjiToArabic mode", () => {
    const { container } = render(
      <I18nProvider initialLang="en">
        <NumberGameCard
          difficulty="easy"
          mode="kanjiToArabic"
          sessionId={1}
          onSessionEvent={mock()}
          reviewQuestions={[6]}
        />
      </I18nProvider>,
    )

    const keys = Array.from(container.querySelectorAll("#number-pad button")).map(button => button.textContent)
    expect(keys).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"])
  })
})

describe("NumberGameCard locale formatting", () => {
  it.each([
    ["es" as const, "es-ES", "Comprobar"],
    ["en" as const, "en-US", "Check"],
    ["ja" as const, "ja-JP", "チェック"],
  ])("formats 5-digit prompts and answers using %s (%s)", async (lang, locale, checkLabel) => {
    const value = 38600
    const expected = value.toLocaleString(locale)

    render(
      <I18nProvider initialLang={lang}>
        <NumberGameCard
          difficulty="expert"
          mode="arabicToKanji"
          sessionId={1}
          onSessionEvent={mock()}
          reviewQuestions={[value]}
        />
      </I18nProvider>,
    )

    expect(screen.getByText(expected)).toBeInTheDocument()

    cleanup()

    const { container } = render(
      <I18nProvider initialLang={lang}>
        <NumberGameCard
          difficulty="expert"
          mode="kanjiToArabic"
          sessionId={1}
          onSessionEvent={mock()}
          reviewQuestions={[value]}
        />
      </I18nProvider>,
    )

    for (const digit of String(value)) {
      fireEvent.click(screen.getByRole("button", { name: digit }))
    }
    fireEvent.click(await screen.findByRole("button", { name: checkLabel }))

    const resultSheet = container.querySelector(".result-sheet")
    expect(resultSheet).not.toBeNull()
    expect(resultSheet!.textContent).toContain(expected)
  })
})
