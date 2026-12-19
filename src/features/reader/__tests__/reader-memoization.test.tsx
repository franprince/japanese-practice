import { afterAll, afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { IpadicFeatures } from 'kuromoji'
import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { SpeakButton } from '@/components/ui/speak-button'
import { I18nProvider, useI18n, type Language as AppLanguage } from '@/lib/i18n'
import { KanjiDetails } from '../components/KanjiSheet'
import { LanguagePicker } from '../components/LanguagePicker'
import { LyricsRow, LyricsView } from '../components/LyricsView'
import {
  DictionaryFootnote,
  DisplayControls,
  ProviderBadge,
  Reading,
  TranslationContent,
  TranslationLinks,
  type Translation,
} from '../components/SentenceView'
import * as analyzeLib from '../lib/analyze'
import * as dictionary from '../lib/dictionary'
import * as japaneseLib from '../lib/japanese'
import * as languages from '../lib/languages'
import * as translate from '../lib/translate'
import ReaderApp from '../reader-app'
import { vi } from './vi'

const SENTENCE_TEXT = '本を読む'
const LYRICS_TEXT = '本を読む\n猫を見る'

function I18nWrapper({ children }: { children: ReactNode }) {
  return <I18nProvider initialLang="en">{children}</I18nProvider>
}

function makeToken(
  surface: string,
  pos: string,
  reading: string,
  basic = surface,
  detail = '一般',
): IpadicFeatures {
  return {
    word_id: 1,
    word_type: 'KNOWN',
    word_position: 1,
    surface_form: surface,
    pos,
    pos_detail_1: detail,
    pos_detail_2: '*',
    pos_detail_3: '*',
    conjugated_type: '*',
    conjugated_form: '*',
    basic_form: basic,
    reading,
    pronunciation: reading,
  }
}

function tokenizeFixture(text: string): IpadicFeatures[] {
  if (text.includes('\n')) {
    return [
      makeToken('本', '名詞', 'ホン'),
      makeToken('を', '助詞', 'ヲ', 'を', '格助詞'),
      makeToken('読む', '動詞', 'ヨム', '読む', '自立'),
      makeToken('\n', '記号', '\n', '\n', '空白'),
      makeToken('猫', '名詞', 'ネコ'),
      makeToken('を', '助詞', 'ヲ', 'を', '格助詞'),
      makeToken('見る', '動詞', 'ミル', '見る', '自立'),
    ]
  }
  return [
    makeToken('本', '名詞', 'ホン'),
    makeToken('を', '助詞', 'ヲ', 'を', '格助詞'),
    makeToken('読む', '動詞', 'ヨム', '読む', '自立'),
  ]
}

const CORE_WORDS: dictionary.RawWord[] = [
  [['本'], ['ほん'], [[['noun'], ['book'], []]], 1, 'N5'],
  [['読む'], ['よむ'], [[['godan verb'], ['to read'], []]], 1, 'N5'],
  [['猫'], ['ねこ'], [[['noun'], ['cat'], []]], 1, 'N5'],
  [['見る'], ['みる'], [[['ichidan verb'], ['to see'], []]], 1, 'N5'],
]

const CORE_KANJI = [
  ['本', ['book', 'origin'], ['ホン'], ['もと'], 5, 1, 'N5'],
  ['読', ['read'], ['ドク'], ['よ.む'], 14, 2, 'N5'],
  ['猫', ['cat'], ['ビョウ'], ['ねこ'], 11, null, 'N3'],
  ['見', ['see'], ['ケン'], ['み.る'], 7, 1, 'N5'],
]

const META: dictionary.Meta = { words: 'test-words', kanji: 'test-kanji' }

class MockWorker {
  onmessage: ((e: MessageEvent) => void) | null = null
  postMessage(msg: { id: number; text?: string }) {
    const tokens = msg.text ? tokenizeFixture(msg.text) : undefined
    queueMicrotask(() => {
      this.onmessage?.({ data: { id: msg.id, tokens } } as MessageEvent)
    })
  }
}

function stubWideScreen() {
  const mm = ((query: string) => ({
    matches: query.includes('1024'),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
  vi.stubGlobal('matchMedia', mm)
  window.matchMedia = mm
}

function stubReaderFetch(restPromise?: Promise<dictionary.RawWord[]>, options?: { configured?: boolean }) {
  vi.stubGlobal('fetch', (async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.endsWith('words-common.json')) return new Response(JSON.stringify(CORE_WORDS))
    if (url.endsWith('kanji.json')) return new Response(JSON.stringify(CORE_KANJI))
    if (url.endsWith('meta.json')) return new Response(JSON.stringify(META))
    if (url.endsWith('words-rest.json')) {
      const words = restPromise ? await restPromise : []
      return new Response(JSON.stringify(words))
    }
    if (url.endsWith('strokes.json')) return new Response('{}')
    if (url.includes('/api/reader/languages')) {
      const payload = options?.configured === undefined
        ? { languages: [], detected: 'EN-US' }
        : { languages: [], detected: 'EN-US', configured: options.configured }
      return new Response(JSON.stringify(payload))
    }
    return new Response(JSON.stringify({ text: 'Read a book', provider: 'DeepL' }))
  }) as typeof fetch)
}

function makeLyricsLines(count: number): analyzeLib.ReadingLine[] {
  const lines: analyzeLib.ReadingLine[] = []
  let index = 0
  for (let i = 0; i < count; i++) {
    const firstWord: analyzeLib.Segment = {
      type: 'word',
      index: index++,
      surface: `本${i}`,
      base: '本',
      reading: 'ほん',
      romaji: 'hon',
      furigana: [{ text: '本', rt: 'ほん' }, { text: String(i) }],
      posLabel: 'noun',
      parts: [],
      entries: [],
    }
    const secondWord: analyzeLib.Segment = {
      type: 'word',
      index: index++,
      surface: `読む${i}`,
      base: '読む',
      reading: 'よむ',
      romaji: 'yomu',
      furigana: [{ text: '読', rt: 'よ' }, { text: `む${i}` }],
      posLabel: 'verb',
      parts: [],
      entries: [],
    }
    lines.push({
      text: `${firstWord.surface}${secondWord.surface}`,
      segments: [firstWord, secondWord],
    })
  }
  return lines
}

function StatefulLyricsHarness({
  lines,
  translation,
  detected,
  target,
}: {
  lines: analyzeLib.ReadingLine[]
  translation?: Translation
  detected?: string
  target?: string
}) {
  const [selected, setSelected] = useState<number>()
  const [options, setOptions] = useState({ furigana: true, romaji: true })
  const text = useMemo(() => lines.map((line) => line.text).join('\n'), [lines])
  const language = useMemo(
    () => ({ languages: [], detected, target, choice: { mode: 'auto' as const }, onChoice: () => {} }),
    [detected, target],
  )
  const handleSelect = useCallback((idx: number) => setSelected((cur) => (cur === idx ? undefined : idx)), [])
  const handleKanji = useCallback(() => {}, [])
  return (
    <LyricsView
      text={text}
      lines={lines}
      translation={translation}
      options={options}
      onOptions={setOptions}
      language={language}
      selected={selected}
      onSelect={handleSelect}
      onKanji={handleKanji}
    />
  )
}

describe('Reader memoization and prop stability', () => {
  beforeEach(() => {
    dictionary.resetDictionary()
    languages.resetLanguageCacheForTests()
    translate.resetTranslateCacheForTests()
    ;(window as unknown as { happyDOM?: { setURL: (url: string) => void } }).happyDOM?.setURL('http://localhost:3000/')
    localStorage.clear()
    sessionStorage.clear()
    stubWideScreen()
    vi.stubGlobal('Worker', MockWorker)
  })

  afterEach(() => {
    cleanup()
    ;(window as unknown as { happyDOM?: { setURL: (url: string) => void } }).happyDOM?.setURL('http://localhost:3000/')
    localStorage.clear()
    sessionStorage.clear()
    languages.resetLanguageCacheForTests()
    translate.resetTranslateCacheForTests()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  afterAll(() => {
    dictionary.resetDictionary()
  })

  it('skips wordsWithKanji, transcriptions while typing in sentence mode', async () => {
    stubReaderFetch()
    const wordsWithKanjiSpy = vi.spyOn(dictionary, 'wordsWithKanji')
    const wordsWithKanjiAsyncSpy = vi.spyOn(dictionary, 'wordsWithKanjiAsync')
    const transcriptionsSpy = vi.spyOn(analyzeLib, 'transcriptions')

    window.history.replaceState(null, '', `/?q=${encodeURIComponent(SENTENCE_TEXT)}`)
    render(<ReaderApp title="Reader" />, { wrapper: I18nWrapper })

    await screen.findByRole('heading', { name: 'Words' })
    await screen.findByRole('complementary', { name: 'Kanji' })

    // Reset counters after initial load and debounced analysis settle
    wordsWithKanjiSpy.mockClear()
    wordsWithKanjiAsyncSpy.mockClear()
    transcriptionsSpy.mockClear()

    const textarea = screen.getByLabelText('Text to read') as HTMLTextAreaElement

    // Type several keystrokes synchronously (before the 280ms debounce fires)
    await act(async () => {
      fireEvent.change(textarea, { target: { value: `${SENTENCE_TEXT}あ` } })
      fireEvent.change(textarea, { target: { value: `${SENTENCE_TEXT}あい` } })
      fireEvent.change(textarea, { target: { value: `${SENTENCE_TEXT}あいう` } })
    })

    expect(textarea.value).toBe(`${SENTENCE_TEXT}あいう`)
    expect(wordsWithKanjiSpy).toHaveBeenCalledTimes(0)
    expect(wordsWithKanjiAsyncSpy).toHaveBeenCalledTimes(0)
    expect(transcriptionsSpy).toHaveBeenCalledTimes(0)
  })

  it('skips wordsWithKanji, transcriptions while typing in lyrics mode', async () => {
    stubReaderFetch()
    const wordsWithKanjiSpy = vi.spyOn(dictionary, 'wordsWithKanji')
    const wordsWithKanjiAsyncSpy = vi.spyOn(dictionary, 'wordsWithKanjiAsync')
    const transcriptionsSpy = vi.spyOn(analyzeLib, 'transcriptions')

    window.history.replaceState(null, '', `/?q=${encodeURIComponent(LYRICS_TEXT)}`)
    render(<ReaderApp title="Reader" />, { wrapper: I18nWrapper })

    await screen.findByRole('list', { name: 'Lyrics' })
    await screen.findByRole('complementary', { name: 'Kanji' })

    wordsWithKanjiSpy.mockClear()
    wordsWithKanjiAsyncSpy.mockClear()
    transcriptionsSpy.mockClear()

    const textarea = screen.getByLabelText('Text to read') as HTMLTextAreaElement

    await act(async () => {
      fireEvent.change(textarea, { target: { value: `${LYRICS_TEXT}あ` } })
      fireEvent.change(textarea, { target: { value: `${LYRICS_TEXT}あい` } })
    })

    expect(wordsWithKanjiSpy).toHaveBeenCalledTimes(0)
    expect(wordsWithKanjiAsyncSpy).toHaveBeenCalledTimes(0)
    expect(transcriptionsSpy).toHaveBeenCalledTimes(0)
  })

  it('does not invoke wordsWithKanji when selecting words while panelKanji is unchanged', async () => {
    stubReaderFetch()
    const wordsWithKanjiSpy = vi.spyOn(dictionary, 'wordsWithKanji')
    const wordsWithKanjiAsyncSpy = vi.spyOn(dictionary, 'wordsWithKanjiAsync')

    window.history.replaceState(null, '', `/?q=${encodeURIComponent(SENTENCE_TEXT)}`)
    render(<ReaderApp title="Reader" />, { wrapper: I18nWrapper })

    await screen.findByRole('heading', { name: 'Words' })
    await screen.findByRole('complementary', { name: 'Kanji' })

    wordsWithKanjiSpy.mockClear()
    wordsWithKanjiAsyncSpy.mockClear()

    // Click a word button in SentenceView (読む renders with furigana/romaji as 読(よ)むyomu)
    const wordButtons = screen.getAllByRole('button', { pressed: false }).filter((b) => b.textContent?.includes('yomu'))
    expect(wordButtons.length).toBeGreaterThan(0)

    await act(async () => {
      fireEvent.click(wordButtons[0]!)
    })

    expect(wordsWithKanjiSpy).toHaveBeenCalledTimes(0)
    expect(wordsWithKanjiAsyncSpy).toHaveBeenCalledTimes(0)
  })

  it('does not invoke wordsWithKanji when selecting words in lyrics mode while panelKanji is unchanged', async () => {
    stubReaderFetch()
    const wordsWithKanjiSpy = vi.spyOn(dictionary, 'wordsWithKanji')
    const wordsWithKanjiAsyncSpy = vi.spyOn(dictionary, 'wordsWithKanjiAsync')

    window.history.replaceState(null, '', `/?q=${encodeURIComponent(LYRICS_TEXT)}`)
    render(<ReaderApp title="Reader" />, { wrapper: I18nWrapper })

    await screen.findByRole('list', { name: 'Lyrics' })
    await screen.findByRole('complementary', { name: 'Kanji' })

    wordsWithKanjiSpy.mockClear()
    wordsWithKanjiAsyncSpy.mockClear()

    // Click a word button in LyricsView (猫 renders with furigana as 猫(ねこ))
    const catButton = screen.getAllByRole('button', { pressed: false }).find((b) => b.textContent?.includes('猫'))
    expect(catButton).toBeDefined()

    await act(async () => {
      fireEvent.click(catButton!)
    })

    expect(wordsWithKanjiSpy).toHaveBeenCalledTimes(0)
    expect(wordsWithKanjiAsyncSpy).toHaveBeenCalledTimes(0)
  })

  it('updates KanjiDetails example words when dictVersion increments after loadRest adds words', async () => {
    // Ensure core dictionary has loaded at least once
    stubReaderFetch()
    await dictionary.loadCore()

    const wordsWithKanjiSpy = vi.spyOn(dictionary, 'wordsWithKanji')
    const wordsWithKanjiAsyncSpy = vi.spyOn(dictionary, 'wordsWithKanjiAsync')
    const onKanji = vi.fn()

    let rerender!: ReturnType<typeof render>['rerender']
    await act(async () => {
      const rendered = render(<KanjiDetails char="本" dictVersion={1} onKanji={onKanji} />, { wrapper: I18nWrapper })
      rerender = rendered.rerender
    })

    expect(wordsWithKanjiSpy).toHaveBeenCalledTimes(0)
    expect(wordsWithKanjiAsyncSpy).toHaveBeenCalledTimes(1)

    // Re-rendering with unchanged props skips KanjiDetails completely
    await act(async () => {
      rerender(<KanjiDetails char="本" dictVersion={1} onKanji={onKanji} />)
    })
    expect(wordsWithKanjiAsyncSpy).toHaveBeenCalledTimes(1)

    // Simulate loadRest adding a new uncommon word containing 本, followed by dictVersion increment
    // A one-character headword ranks inside the 12-example limit even with the full common dictionary loaded.
    const uniqueReading = 'ほんテスト'
    dictionary.addWords([[['本'], [uniqueReading], [[['noun'], ['book test'], []]], 1, 'N5']])

    await act(async () => {
      rerender(<KanjiDetails char="本" dictVersion={2} onKanji={onKanji} />)
    })

    await waitFor(() => {
      expect(screen.getByText(uniqueReading)).toBeInTheDocument()
    })
    expect(wordsWithKanjiSpy).toHaveBeenCalledTimes(0)
    expect(wordsWithKanjiAsyncSpy).toHaveBeenCalledTimes(2)

    // Subsequent re-render with the same dictVersion remains memoized
    await act(async () => {
      rerender(<KanjiDetails char="本" dictVersion={2} onKanji={onKanji} />)
    })
    expect(wordsWithKanjiAsyncSpy).toHaveBeenCalledTimes(2)
  })

  it('re-renders only the affected Reading lines on word clicks in a 60-line song', async () => {
    const lines = makeLyricsLines(60)
    const readingSpy = vi.spyOn(Reading as unknown as { type: (...args: unknown[]) => unknown }, 'type')
    const hiraToKataSpy = vi.spyOn(japaneseLib, 'hiraToKata')

    render(<StatefulLyricsHarness lines={lines} />, { wrapper: I18nWrapper })

    expect(readingSpy).toHaveBeenCalledTimes(60)
    expect(hiraToKataSpy).toHaveBeenCalledTimes(0)

    readingSpy.mockClear()
    hiraToKataSpy.mockClear()

    // Click a word on line 0: only line 0 should re-render
    const line0Word = screen.getAllByRole('button', { pressed: false }).find((b) => b.textContent?.includes('本(ほん)0'))
    expect(line0Word).toBeDefined()
    await act(async () => {
      fireEvent.click(line0Word!)
    })
    expect(readingSpy).toHaveBeenCalledTimes(1)
    expect(line0Word).toHaveAttribute('aria-pressed', 'true')
    expect(hiraToKataSpy).toHaveBeenCalledTimes(0)

    readingSpy.mockClear()

    // Click a word on line 1: only line 0 (deselected) and line 1 (selected) should re-render
    const line1Word = screen.getAllByRole('button', { pressed: false }).find((b) => b.textContent?.includes('本(ほん)1'))
    expect(line1Word).toBeDefined()
    await act(async () => {
      fireEvent.click(line1Word!)
    })
    expect(readingSpy).toHaveBeenCalledTimes(2)
    expect(line0Word).toHaveAttribute('aria-pressed', 'false')
    expect(line1Word).toHaveAttribute('aria-pressed', 'true')
    expect(hiraToKataSpy).toHaveBeenCalledTimes(0)

    readingSpy.mockClear()

    // Click another word on line 1: only line 1 should re-render
    const line1SecondWord = screen.getAllByRole('button', { pressed: false }).find((b) => b.textContent?.includes('読(よ)む1'))
    expect(line1SecondWord).toBeDefined()
    await act(async () => {
      fireEvent.click(line1SecondWord!)
    })
    expect(readingSpy).toHaveBeenCalledTimes(1)
    expect(line1SecondWord).toHaveAttribute('aria-pressed', 'true')

    readingSpy.mockClear()

    // Closing the word details card re-renders only line 1
    const closeButton = screen.getByRole('button', { name: 'Close word details' })
    await act(async () => {
      fireEvent.click(closeButton)
    })
    expect(readingSpy).toHaveBeenCalledTimes(1)
    expect(line1SecondWord).toHaveAttribute('aria-pressed', 'false')
  })

  it('re-renders at most 2 LyricsRow/Reading rows and 0 shared child components or persistent SpeakButtons on word clicks in a 50-line song', async () => {
    const lines = makeLyricsLines(50)
    const translatedLines = lines.map((_, i) => `Translation line ${i + 1}`)
    const translation: Translation = {
      status: 'done',
      value: translatedLines.join('\n'),
      provider: 'DeepL',
      lines: translatedLines,
    }

    const originalSpeechSynthesis = Object.getOwnPropertyDescriptor(window, 'speechSynthesis')
    const getVoicesSpy = vi.fn(() => [{ lang: 'ja-JP', name: 'Kyoko' } as SpeechSynthesisVoice])
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        getVoices: getVoicesSpy,
        addEventListener: () => {},
        removeEventListener: () => {},
        cancel: () => {},
        speak: () => {},
      },
      writable: true,
      enumerable: true,
      configurable: true,
    })

    const lyricsRowSpy = vi.spyOn(LyricsRow as unknown as { type: (...args: unknown[]) => unknown }, 'type')
    const readingSpy = vi.spyOn(Reading as unknown as { type: (...args: unknown[]) => unknown }, 'type')
    const translationContentSpy = vi.spyOn(TranslationContent as unknown as { type: (...args: unknown[]) => unknown }, 'type')
    const speakButtonSpy = vi.spyOn(SpeakButton as unknown as { type: (...args: unknown[]) => unknown }, 'type')
    const languagePickerSpy = vi.spyOn(LanguagePicker as unknown as { type: (...args: unknown[]) => unknown }, 'type')
    const displayControlsSpy = vi.spyOn(DisplayControls as unknown as { type: (...args: unknown[]) => unknown }, 'type')
    const translationLinksSpy = vi.spyOn(TranslationLinks as unknown as { type: (...args: unknown[]) => unknown }, 'type')
    const providerBadgeSpy = vi.spyOn(ProviderBadge as unknown as { type: (...args: unknown[]) => unknown }, 'type')
    const dictionaryFootnoteSpy = vi.spyOn(DictionaryFootnote as unknown as { type: (...args: unknown[]) => unknown }, 'type')
    const encodeSpy = vi.spyOn(globalThis, 'encodeURIComponent')

    const clearAllSpies = () => {
      lyricsRowSpy.mockClear()
      readingSpy.mockClear()
      translationContentSpy.mockClear()
      speakButtonSpy.mockClear()
      languagePickerSpy.mockClear()
      displayControlsSpy.mockClear()
      translationLinksSpy.mockClear()
      providerBadgeSpy.mockClear()
      dictionaryFootnoteSpy.mockClear()
      encodeSpy.mockClear()
      getVoicesSpy.mockClear()
    }

    try {
      render(
        <StatefulLyricsHarness lines={lines} translation={translation} detected="ES" target="ES" />,
        { wrapper: I18nWrapper },
      )

      expect(lyricsRowSpy).toHaveBeenCalledTimes(50)
      expect(readingSpy).toHaveBeenCalledTimes(50)
      expect(translationContentSpy).toHaveBeenCalledTimes(50)
      expect(speakButtonSpy).toHaveBeenCalledTimes(51)
      expect(languagePickerSpy).toHaveBeenCalledTimes(1)
      expect(displayControlsSpy).toHaveBeenCalledTimes(1)
      expect(translationLinksSpy).toHaveBeenCalledTimes(1)
      expect(providerBadgeSpy).toHaveBeenCalledTimes(1)
      expect(dictionaryFootnoteSpy).toHaveBeenCalledTimes(1)
      expect(encodeSpy).toHaveBeenCalledTimes(1)

      clearAllSpies()

      // Click a word on line 1 (index 0): only 1 LyricsRow, 1 Reading, and the newly mounted SegmentCard SpeakButton render
      const line1Word = screen.getAllByRole('button', { pressed: false }).find((b) => b.textContent?.includes('本(ほん)0'))
      expect(line1Word).toBeDefined()
      await act(async () => {
        fireEvent.click(line1Word!)
      })

      expect(lyricsRowSpy).toHaveBeenCalledTimes(1)
      expect(readingSpy).toHaveBeenCalledTimes(1)
      expect(translationContentSpy).toHaveBeenCalledTimes(0)
      expect(speakButtonSpy).toHaveBeenCalledTimes(1)
      // Only the newly mounted SegmentCard SpeakButton invokes useSyncExternalStore (0 calls from the 51 persistent buttons)
      expect(getVoicesSpy.mock.calls.length).toBeLessThanOrEqual(3)
      expect(languagePickerSpy).toHaveBeenCalledTimes(0)
      expect(displayControlsSpy).toHaveBeenCalledTimes(0)
      expect(translationLinksSpy).toHaveBeenCalledTimes(0)
      expect(providerBadgeSpy).toHaveBeenCalledTimes(0)
      expect(dictionaryFootnoteSpy).toHaveBeenCalledTimes(0)
      expect(encodeSpy).toHaveBeenCalledTimes(0)

      clearAllSpies()

      // Switch selection to line 25 (index 24): at most 2 LyricsRow/Reading rows, 0 shared children, only 1 newly mounted SegmentCard SpeakButton
      const line25Word = screen.getAllByRole('button', { pressed: false }).find((b) => b.textContent?.includes('本(ほん)24'))
      expect(line25Word).toBeDefined()
      await act(async () => {
        fireEvent.click(line25Word!)
      })

      expect(lyricsRowSpy).toHaveBeenCalledTimes(2)
      expect(readingSpy).toHaveBeenCalledTimes(2)
      expect(translationContentSpy).toHaveBeenCalledTimes(0)
      expect(speakButtonSpy).toHaveBeenCalledTimes(1)
      expect(getVoicesSpy.mock.calls.length).toBeLessThanOrEqual(3)
      expect(languagePickerSpy).toHaveBeenCalledTimes(0)
      expect(displayControlsSpy).toHaveBeenCalledTimes(0)
      expect(translationLinksSpy).toHaveBeenCalledTimes(0)
      expect(providerBadgeSpy).toHaveBeenCalledTimes(0)
      expect(dictionaryFootnoteSpy).toHaveBeenCalledTimes(0)
      expect(encodeSpy).toHaveBeenCalledTimes(0)

      clearAllSpies()

      // Closing the word details card re-renders 1 LyricsRow, 1 Reading, 0 SpeakButtons, and 0 getVoices calls
      const closeButton = screen.getByRole('button', { name: 'Close word details' })
      await act(async () => {
        fireEvent.click(closeButton)
      })

      expect(lyricsRowSpy).toHaveBeenCalledTimes(1)
      expect(readingSpy).toHaveBeenCalledTimes(1)
      expect(translationContentSpy).toHaveBeenCalledTimes(0)
      expect(speakButtonSpy).toHaveBeenCalledTimes(0)
      expect(getVoicesSpy).toHaveBeenCalledTimes(0)
      expect(languagePickerSpy).toHaveBeenCalledTimes(0)
      expect(displayControlsSpy).toHaveBeenCalledTimes(0)
      expect(translationLinksSpy).toHaveBeenCalledTimes(0)
      expect(providerBadgeSpy).toHaveBeenCalledTimes(0)
      expect(dictionaryFootnoteSpy).toHaveBeenCalledTimes(0)
      expect(encodeSpy).toHaveBeenCalledTimes(0)
    } finally {
      if (originalSpeechSynthesis) {
        Object.defineProperty(window, 'speechSynthesis', originalSpeechSynthesis)
      } else {
        delete (window as unknown as { speechSynthesis?: unknown }).speechSynthesis
      }
    }
  })

  it('updates LyricsRow immediately when options, translation, language.target, lines, or locale change', async () => {
    const initialLines = makeLyricsLines(2)
    const updatedLines = makeLyricsLines(3)
    const originalSpeechSynthesis = Object.getOwnPropertyDescriptor(window, 'speechSynthesis')
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        getVoices: () => [{ lang: 'ja-JP', name: 'Kyoko' } as SpeechSynthesisVoice],
        addEventListener: () => {},
        removeEventListener: () => {},
        cancel: () => {},
        speak: () => {},
      },
      writable: true,
      enumerable: true,
      configurable: true,
    })

    function LocaleSwitchButton({ nextLang }: { nextLang: AppLanguage }) {
      const { setLang } = useI18n()
      return <button type="button" onClick={() => setLang(nextLang)}>Switch locale</button>
    }

    try {
      const { rerender } = render(
        <>
          <LocaleSwitchButton nextLang="es" />
          <StatefulLyricsHarness
            lines={initialLines}
            translation={{ status: 'done', value: 'First\nSecond', provider: 'DeepL', lines: ['First', 'Second'] }}
            target="ES"
            detected="ES"
          />
        </>,
        { wrapper: I18nWrapper },
      )

      expect(screen.getByText('First')).toBeInTheDocument()
      expect(screen.getAllByText('hon yomu')).toHaveLength(2)
      expect(screen.getByRole('button', { name: 'Listen to line 1' })).toBeInTheDocument()

      // Toggle romaji off via DisplayControls
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Romaji' }))
      })
      expect(screen.queryByText('hon yomu')).toBeNull()

      // Update translation, target, and lines
      await act(async () => {
        rerender(
          <>
            <LocaleSwitchButton nextLang="es" />
            <StatefulLyricsHarness
              lines={updatedLines}
              translation={{ status: 'done', value: 'Uno\nDos\nTres', provider: 'DeepL', lines: ['Uno', 'Dos', 'Tres'] }}
              target="EN-US"
              detected="EN-US"
            />
          </>,
        )
      })

      expect(screen.getByText('Tres')).toBeInTheDocument()
      expect(screen.getAllByRole('listitem')).toHaveLength(3)

      // Switch locale to Spanish and verify row SpeakButton label updates
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Switch locale' }))
      })
      await waitFor(() => {
        expect(screen.queryByRole('button', { name: 'Listen to line 1' })).toBeNull()
      })
    } finally {
      if (originalSpeechSynthesis) {
        Object.defineProperty(window, 'speechSynthesis', originalSpeechSynthesis)
      } else {
        delete (window as unknown as { speechSynthesis?: unknown }).speechSynthesis
      }
    }
  })

  it('defers TranscriptionRows until the details disclosure opens and memoizes it across word clicks', async () => {
    const lines = makeLyricsLines(3)
    const hiraToKataSpy = vi.spyOn(japaneseLib, 'hiraToKata')
    const writeText = vi.fn(() => Promise.resolve())
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })

    try {
      const { container } = render(<StatefulLyricsHarness lines={lines} />, { wrapper: I18nWrapper })

      // Closed by default: TranscriptionRows is not mounted and hiraToKata is not called
      expect(hiraToKataSpy).toHaveBeenCalledTimes(0)
      expect(screen.queryByRole('button', { name: 'Copy hiragana' })).toBeNull()

      // Clicking a word while closed triggers 0 hiraToKata calls
      const line0Word = screen.getAllByRole('button', { pressed: false }).find((b) => b.textContent?.includes('本(ほん)0'))
      expect(line0Word).toBeDefined()
      await act(async () => {
        fireEvent.click(line0Word!)
      })
      expect(hiraToKataSpy).toHaveBeenCalledTimes(0)

      // Opening the <details> disclosure renders hiragana, katakana, and romaji rows with working copy buttons
      const details = container.querySelector('details') as HTMLDetailsElement
      expect(details).not.toBeNull()
      await act(async () => {
        details.open = true
        fireEvent(details, new Event('toggle'))
      })

      expect(hiraToKataSpy).toHaveBeenCalledTimes(1)
      const copyHiragana = screen.getByRole('button', { name: 'Copy hiragana' })
      const copyKatakana = screen.getByRole('button', { name: 'Copy katakana' })
      const copyRomaji = screen.getByRole('button', { name: 'Copy romaji' })

      await act(async () => {
        fireEvent.click(copyHiragana)
        fireEvent.click(copyKatakana)
        fireEvent.click(copyRomaji)
      })
      expect(writeText).toHaveBeenCalledWith('ほんよむ\nほんよむ\nほんよむ')
      expect(writeText).toHaveBeenCalledWith('ホンヨム\nホンヨム\nホンヨム')
      expect(writeText).toHaveBeenCalledWith('hon yomu\nhon yomu\nhon yomu')

      // Subsequent word clicks while open trigger 0 hiraToKata calls
      hiraToKataSpy.mockClear()
      const line1Word = screen.getAllByRole('button', { pressed: false }).find((b) => b.textContent?.includes('本(ほん)1'))
      expect(line1Word).toBeDefined()
      await act(async () => {
        fireEvent.click(line1Word!)
      })
      expect(hiraToKataSpy).toHaveBeenCalledTimes(0)
    } finally {
      if (originalClipboard) {
        Object.defineProperty(navigator, 'clipboard', originalClipboard)
      } else {
        delete (navigator as unknown as { clipboard?: unknown }).clipboard
      }
    }
  })

  it('skips LyricsView and hiraToKata re-renders while typing when translation is unconfigured', async () => {
    stubReaderFetch(undefined, { configured: false })
    const lyricsViewSpy = vi.spyOn(LyricsView as unknown as { type: (...args: unknown[]) => unknown }, 'type')
    const hiraToKataSpy = vi.spyOn(japaneseLib, 'hiraToKata')

    window.history.replaceState(null, '', `/?q=${encodeURIComponent(LYRICS_TEXT)}`)
    render(<ReaderApp title="Reader" />, { wrapper: I18nWrapper })

    await screen.findByRole('list', { name: 'Lyrics' })
    await screen.findByText('Automatic translation is unavailable here.')

    lyricsViewSpy.mockClear()
    hiraToKataSpy.mockClear()

    const textarea = screen.getByLabelText('Text to read') as HTMLTextAreaElement
    await act(async () => {
      fireEvent.change(textarea, { target: { value: `${LYRICS_TEXT}あ` } })
      fireEvent.change(textarea, { target: { value: `${LYRICS_TEXT}あい` } })
      fireEvent.change(textarea, { target: { value: `${LYRICS_TEXT}あいう` } })
    })

    expect(textarea.value).toBe(`${LYRICS_TEXT}あいう`)
    expect(lyricsViewSpy).toHaveBeenCalledTimes(0)
    expect(hiraToKataSpy).toHaveBeenCalledTimes(0)
  })
})
