import { afterEach, describe, expect, it, mock, spyOn } from "bun:test"
import * as kanjiData from "@/lib/japanese/kanji"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { I18nProvider, DEFAULT_LANG } from "@/lib/i18n"
import { ThemeProvider } from "@/lib/theme"
import { LangText } from "@/components/ui/lang-text"
import { ResultDisplay } from "@/components/game/primitives"
import { GameSelectorCard } from "@/components/game-selector-card"
import { NumberPad } from "@/components/numbers/number-pad"
import { DateGameCard } from "@/components/dates/date-game-card"
import { NumberGameCard } from "@/components/numbers/number-game-card"
import { KanjiOptionCard } from "@/components/kanji/kanji-option-card"
import { KanjiGameCard } from "@/components/kanji/kanji-game-card"
import { GameCard as WordsGameCard } from "@/components/words"
import { TranslationContent } from "@/features/reader/components/SentenceView"
import { SegmentCard } from "@/features/reader/components/WordCard"
import { KanjiDetails } from "@/features/reader/components/KanjiSheet"
import * as readerDictionary from "@/features/reader/lib/dictionary"
import type { Segment } from "@/features/reader/lib/analyze"
import NumbersPage from "../../../app/numbers/page"
import { numberPadKeysArabic, numberPadKeysKanji } from "@/lib/japanese/numbers"
import type { KanjiEntry } from "@/lib/japanese/kanji"
import type { DateQuestion } from "@/lib/japanese/dates"
import { parseReviewDeck } from "@/lib/review-deck"
import { createWordReviewQuestion } from "@/lib/review-deck-analyzer"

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
        <LangText lang="zh-Hans" dir="auto">简体中文</LangText>
        <LangText lang="pt-BR">Português</LangText>
        <LangText lang="   ">empty</LangText>
        <LangText>plain</LangText>
      </div>,
    )
    const spans = container.querySelectorAll("span")
    expect(spans[0]).toHaveAttribute("lang", "en")
    expect(spans[1]).toHaveAttribute("lang", "ja")
    expect(spans[2]).toHaveAttribute("lang", "zh-Hans")
    expect(spans[2]).toHaveAttribute("dir", "auto")
    expect(spans[3]).toHaveAttribute("lang", "pt-BR")
    expect(spans[4]).not.toHaveAttribute("lang")
    expect(spans[5]).not.toHaveAttribute("lang")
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
        romaji="nijuuyon"
        t={t as never}
      />,
    )
    expect(screen.getByText("24")).not.toHaveAttribute("lang")
    expect(screen.getByText("—")).not.toHaveAttribute("lang")
    expect(screen.getByText("nijuuyon")).not.toHaveAttribute("lang")
  })

  it("tags romaji with romajiLang when provided", () => {
    render(
      <ResultDisplay
        isCorrect={true}
        expectedAnswer="water"
        userAnswer="water"
        romaji="みず"
        romajiLang="ja"
        t={t as never}
      />,
    )
    expect(screen.getByText("みず")).toHaveAttribute("lang", "ja")
  })

  it("tags expectedSubtext and userSubtext when language props are provided", () => {
    render(
      <ResultDisplay
        isCorrect={false}
        expectedAnswer="あらし"
        expectedAnswerLang="ja"
        expectedSubtext="storm"
        expectedSubtextLang="en"
        userAnswer="みず"
        userAnswerLang="ja"
        userSubtext="agua"
        t={t as never}
      />,
    )
    expect(screen.getByText("あらし")).toHaveAttribute("lang", "ja")
    expect(screen.getByText("storm")).toHaveAttribute("lang", "en")
    expect(screen.getByText("みず")).toHaveAttribute("lang", "ja")
    expect(screen.getByText("agua")).not.toHaveAttribute("lang")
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
    expect(document.querySelector(".result-sheet p")).toHaveAttribute("lang", "ja")
    expect(container.querySelector(".result-user")).toHaveAttribute("lang", "ja")
    expect(screen.getByText("よん")).toHaveAttribute("lang", "ja")
    expect(screen.getByText("yon")).not.toHaveAttribute("lang")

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
    expect(document.querySelector(".result-sheet p")).not.toHaveAttribute("lang")
    expect(container.querySelector(".result-user")).not.toHaveAttribute("lang")
    expect(screen.getByText("よん")).toHaveAttribute("lang", "ja")
    expect(screen.getByText("yon")).not.toHaveAttribute("lang")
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
      <I18nProvider initialLang="es"><KanjiOptionCard
        kanji={kanjiEnOnly}
        difficulty="easy"
        language="es"
        isSelected={false}
        isCorrect={null}
        isRevealed={false}
        onClick={mock()}
        disabled={false}
      /></I18nProvider>,
    )
    expect(screen.getByText("storm")).toHaveAttribute("lang", "en")

    rerender(
      <I18nProvider initialLang="es"><KanjiOptionCard
        kanji={kanjiWithEs}
        difficulty="easy"
        language="es"
        isSelected={false}
        isCorrect={null}
        isRevealed={false}
        onClick={mock()}
        disabled={false}
      /></I18nProvider>,
    )
    expect(screen.getByText("agua")).not.toHaveAttribute("lang")

    rerender(
      <I18nProvider initialLang="es"><KanjiOptionCard
        kanji={kanjiWithEs}
        difficulty="easy"
        language="ja"
        isSelected={false}
        isCorrect={null}
        isRevealed={false}
        onClick={mock()}
        disabled={false}
      /></I18nProvider>,
    )
    expect(screen.getByText("water")).toHaveAttribute("lang", "en")

    rerender(
      <I18nProvider initialLang="en"><KanjiOptionCard
        kanji={kanjiEnOnly}
        difficulty="easy"
        language="en"
        isSelected={false}
        isCorrect={null}
        isRevealed={false}
        onClick={mock()}
        disabled={false}
      /></I18nProvider>,
    )
    expect(screen.getByText("storm")).not.toHaveAttribute("lang")
  })

  it("tags fallback kana with lang='ja' in KanjiOptionCard until romaji resolves", async () => {
    render(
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

    // Before async getKanaRomajiMap resolves, both the main reading and fallback reading are kana with lang="ja".
    const initialKanaSpans = screen.getAllByText("みず")
    expect(initialKanaSpans).toHaveLength(2)
    for (const span of initialKanaSpans) {
      expect(span).toHaveAttribute("lang", "ja")
    }

    // Once romaji resolves, the secondary reading renders romaji without lang="ja".
    const romajiSpan = await screen.findByText("mizu")
    expect(romajiSpan).not.toHaveAttribute("lang")
  })

  it("tags fallback meanings and kana readings in KanjiGameCard ResultDisplay", async () => {
    const loader = spyOn(kanjiData, "loadKanjiByLevels").mockResolvedValue([kanjiEnOnly, kanjiWithEs])
    try {
      const { container } = render(
        <I18nProvider initialLang="es">
          <KanjiGameCard difficulty="easy" sessionId={1} onSessionEvent={mock()} reviewQuestions={[kanjiEnOnly]} />
        </I18nProvider>,
      )
      const option = await screen.findByText("storm")
      fireEvent.click(option)
      const expectedReading = container.querySelector(".result-sheet p[lang='ja']:not(.result-user)")
      expect(expectedReading).not.toBeNull()
      expect(expectedReading).toHaveTextContent("あらし")
      const userReading = container.querySelector(".result-sheet .result-user[lang='ja']")
      expect(userReading).not.toBeNull()
      expect(userReading).toHaveTextContent("あらし")
      const fallbackMeanings = container.querySelectorAll(".result-sheet p span[lang='en']")
      expect(fallbackMeanings).toHaveLength(2)
      expect(fallbackMeanings[0]).toHaveTextContent("storm")
      expect(fallbackMeanings[1]).toHaveTextContent("storm")
    } finally { loader.mockRestore() }
  })

  it("omits lang on the fallback reading label when currentKanji.reading is missing", async () => {
    const kanjiWithoutReading: KanjiEntry = {
      char: "空",
      reading: undefined as unknown as string,
      meaning_en: "sky",
      meaning_es: "cielo",
      jlpt: "jlpt-n5",
    }
    const loader = spyOn(kanjiData, "loadKanjiByLevels").mockResolvedValue([kanjiWithoutReading, kanjiWithEs])
    try {
      render(
        <I18nProvider initialLang="es">
          <KanjiGameCard difficulty="easy" sessionId={1} onSessionEvent={mock()} reviewQuestions={[kanjiWithoutReading]} />
        </I18nProvider>,
      )
      const option = await screen.findByText("cielo")
      fireEvent.click(option)
      const fallbackReading = screen.getByText("Lectura")
      expect(fallbackReading).not.toHaveAttribute("lang")
    } finally { loader.mockRestore() }
  })
})

describe("Reader WordCard and KanjiSheet English dictionary language attributes", () => {
  const sampleKanji: readerDictionary.Kanji = {
    char: "読",
    meanings: ["read", "peruse"],
    onyomi: ["ドク"],
    kunyomi: ["よ.む"],
    strokeCount: 14,
    grade: 2,
    jlpt: "N5",
  }

  const sampleWord: readerDictionary.Word = {
    id: 1,
    kanji: ["読む"],
    kana: ["よむ"],
    senses: [
      {
        pos: ["godan verb"],
        notes: ["transitive"],
        glosses: ["to read", "to recite"],
      },
    ],
    common: true,
    jlpt: "N5",
  }

  const alternateWord: readerDictionary.Word = {
    id: 2,
    kanji: ["詠む"],
    kana: ["よむ"],
    senses: [
      {
        pos: ["godan verb"],
        notes: [],
        glosses: ["to compose poetry"],
      },
    ],
    common: false,
    jlpt: "",
  }

  for (const locale of ["es", "ja"] as const) {
    it(`tags JMdict and KANJIDIC English strings with lang='en' in WordCard under ${locale} locale`, () => {
      const getKanjiSpy = spyOn(readerDictionary, "getKanji").mockImplementation((char) => (char === "読" ? sampleKanji : undefined))
      try {
        const segmentWithEntry: Segment = {
          type: "word",
          index: 0,
          surface: "読んで",
          base: "読む",
          reading: "よむ",
          romaji: "yomu",
          furigana: [{ text: "読", rt: "よ" }, { text: "む" }],
          posLabel: "verb",
          parts: [
            { surface: "読ん", base: "読む" },
            { surface: "で", base: "て", note: "te-form (and / then)" },
          ],
          entries: [sampleWord, alternateWord],
        }
        const segmentWithoutEntry: Segment = {
          type: "word",
          index: 1,
          surface: "テスト",
          base: "テスト",
          reading: "てすと",
          romaji: "tesuto",
          furigana: [{ text: "テスト" }],
          posLabel: "proper noun",
          parts: [],
          entries: [],
        }

        render(
          <I18nProvider initialLang={locale}>
            <div>
              <SegmentCard segment={segmentWithEntry} onKanji={mock()} />
              <SegmentCard segment={segmentWithoutEntry} onKanji={mock()} />
            </div>
          </I18nProvider>,
        )

        expect(screen.getByText("godan verb")).toHaveAttribute("lang", "en")
        expect(screen.getByText("transitive")).toHaveAttribute("lang", "en")
        expect(screen.getByText("to read; to recite")).toHaveAttribute("lang", "en")
        expect(screen.getByText("read, peruse")).toHaveAttribute("lang", "en")
        expect(screen.getByText("proper noun")).toHaveAttribute("lang", "en")
        expect(screen.getByText("te-form (and / then)")).toHaveAttribute("lang", "en")

        fireEvent.click(screen.getByRole("button", { name: /\+1/ }))
        expect(screen.getByText("to compose poetry")).toHaveAttribute("lang", "en")
        expect(screen.getByText("詠む")).toHaveAttribute("lang", "ja")
      } finally {
        getKanjiSpy.mockRestore()
      }
    })

    it(`tags KANJIDIC meanings and example glosses with lang='en' in KanjiSheet under ${locale} locale`, async () => {
      const getKanjiSpy = spyOn(readerDictionary, "getKanji").mockReturnValue(sampleKanji)
      const wordsWithKanjiIfReadySpy = spyOn(readerDictionary, "wordsWithKanjiIfReady").mockReturnValue(undefined)
      const wordsWithKanjiAsyncSpy = spyOn(readerDictionary, "wordsWithKanjiAsync").mockResolvedValue([sampleWord])
      const getStrokesSpy = spyOn(readerDictionary, "getStrokes").mockResolvedValue(undefined)
      try {
        render(
          <I18nProvider initialLang={locale}>
            <KanjiDetails char="読" onKanji={mock()} />
          </I18nProvider>,
        )

        expect(screen.getByText("read, peruse")).toHaveAttribute("lang", "en")
        expect(await screen.findByText("to read, to recite")).toHaveAttribute("lang", "en")
        expect(screen.getByText("よむ")).toHaveAttribute("lang", "ja")
        expect(screen.getByText("ドク")).toHaveAttribute("lang", "ja")
      } finally {
        getKanjiSpy.mockRestore()
        wordsWithKanjiIfReadySpy.mockRestore()
        wordsWithKanjiAsyncSpy.mockRestore()
        getStrokesSpy.mockRestore()
      }
    })
  }
})

describe("Numbers page language attributes", () => {
  it("wraps 漢 in lang='ja' in the configuration tag and both mode toggle buttons", async () => {
    const { container } = render(
      <ThemeProvider>
        <I18nProvider initialLang="es">
          <NumbersPage />
        </I18nProvider>
      </ThemeProvider>,
    )

    const configKanji = container.querySelector(".config-tag span[lang='ja']")
    expect(configKanji).not.toBeNull()
    expect(configKanji).toHaveTextContent("漢")

    const settingsButton = screen.getByRole("button", { name: /Ajustes/i })
    fireEvent.click(settingsButton)

    const arabicToKanjiBtn = await screen.findByRole("button", { name: "123 → 漢" })
    const kanjiToArabicBtn = screen.getByRole("button", { name: "漢 → 123" })
    expect(arabicToKanjiBtn.querySelector("span[lang='ja']")).toHaveTextContent("漢")
    expect(kanjiToArabicBtn.querySelector("span[lang='ja']")).toHaveTextContent("漢")
  })
})

describe("SentenceView TranslationContent language attributes", () => {
  it("tags translation.value with BCP 47 lang and dir='auto' while keeping ProviderBadge outside", () => {
    render(
      <I18nProvider initialLang="es">
        <TranslationContent
          translation={{ status: "done", value: "مرحبا بالعالم", provider: "DeepL" }}
          target="AR"
        />
      </I18nProvider>,
    )

    const translatedSpan = screen.getByText("مرحبا بالعالم")
    expect(translatedSpan).toHaveAttribute("lang", "ar")
    expect(translatedSpan).toHaveAttribute("dir", "auto")

    const badgeLink = screen.getByRole("link")
    expect(translatedSpan.contains(badgeLink)).toBe(false)
    expect(badgeLink).not.toHaveAttribute("lang")
    expect(badgeLink.parentElement).not.toHaveAttribute("lang")
  })

  it("formats regional and script BCP 47 tags via toTag", () => {
    render(
      <I18nProvider initialLang="es">
        <TranslationContent
          translation={{ status: "done", value: "你好世界", provider: "DeepL" }}
          target="ZH-HANS"
          attribution={false}
        />
      </I18nProvider>,
    )

    const translatedSpan = screen.getByText("你好世界")
    expect(translatedSpan).toHaveAttribute("lang", "zh-Hans")
    expect(translatedSpan).toHaveAttribute("dir", "auto")
  })
})

describe("Words GameCard and review-deck meaningLang attributes", () => {
  const defaultFilter = { selectedGroups: ["a"], minLength: 1, maxLength: 6 }

  it("sets meaningLang='en' in createWordReviewQuestion and backfills legacy saved analyzer items on parse", () => {
    const created = createWordReviewQuestion({ kana: "ねこ", kanji: "猫", meaning: "cat" })
    expect(created?.word?.meaningLang).toBe("en")

    const legacyRaw = JSON.stringify({
      version: 1,
      items: [
        {
          key: "hiragana:ねこ:猫",
          source: "saved",
          addedAt: 1,
          question: {
            word: { kana: "ねこ", romaji: "neko", type: "hiragana", meaning: "cat", groups: [], kanji: "猫" },
            options: null,
          },
        },
        {
          key: "hiragana:いぬ:犬",
          source: "missed",
          addedAt: 2,
          question: {
            word: { kana: "いぬ", romaji: "inu", type: "hiragana", meaning: "perro", groups: ["a"], kanji: "犬" },
            options: null,
          },
        },
      ],
    })

    const parsed = parseReviewDeck("words", legacyRaw)
    expect(parsed).toHaveLength(2)
    expect(parsed[0]!.question.word?.meaningLang).toBe("en")
    expect(parsed[1]!.question.word?.meaningLang).toBeUndefined()
  })

  it("tags English word meaning with lang='en' under ja locale and for saved analyzer words under es/ja", async () => {
    const analyzerWord = createWordReviewQuestion({ kana: "ねこ", kanji: "猫", meaning: "cat" })!

    // 1) Saved analyzer word under Spanish UI locale -> lang="en"
    const { unmount } = render(
      <I18nProvider initialLang="es">
        <WordsGameCard
          mode="hiragana"
          filter={defaultFilter}
          gameType="words"
          sessionId={1}
          onSessionEvent={mock()}
          reviewQuestions={[analyzerWord]}
        />
      </I18nProvider>,
    )
    const inputEs = await screen.findByRole("textbox")
    fireEvent.change(inputEs, { target: { value: "neko" } })
    fireEvent.click(screen.getByRole("button", { name: /Comprobar/i }))
    expect(await screen.findByText("cat")).toHaveAttribute("lang", "en")
    unmount()

    // 2) Wordset fallback word (no meaningLang) under Japanese UI locale -> lang="en"
    const wordsetFallback = {
      word: { kana: "いぬ", romaji: "inu", type: "hiragana" as const, meaning: "dog", groups: ["a"], kanji: "犬" },
      options: null,
    }
    const jaRender = render(
      <I18nProvider initialLang="ja">
        <WordsGameCard
          mode="hiragana"
          filter={defaultFilter}
          gameType="words"
          sessionId={2}
          onSessionEvent={mock()}
          reviewQuestions={[wordsetFallback]}
        />
      </I18nProvider>,
    )
    const inputJa = await screen.findByRole("textbox")
    fireEvent.change(inputJa, { target: { value: "inu" } })
    fireEvent.click(await screen.findByRole("button", { name: /チェック/ }))
    await waitFor(() => {
      expect(screen.getByText("dog")).toHaveAttribute("lang", "en")
    })
    jaRender.unmount()

    // 3) Saved analyzer word under English UI locale -> omits lang (matches UI locale)
    render(
      <I18nProvider initialLang="en">
        <WordsGameCard
          mode="hiragana"
          filter={defaultFilter}
          gameType="words"
          sessionId={3}
          onSessionEvent={mock()}
          reviewQuestions={[analyzerWord]}
        />
      </I18nProvider>,
    )
    const inputEn = await screen.findByRole("textbox")
    fireEvent.change(inputEn, { target: { value: "neko" } })
    fireEvent.click(screen.getByRole("button", { name: /Check/i }))
    expect(await screen.findByText("cat")).not.toHaveAttribute("lang")
  })
})
