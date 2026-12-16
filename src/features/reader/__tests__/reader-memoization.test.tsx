import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { IpadicFeatures } from 'kuromoji'
import { KanjiDetails } from '../components/KanjiSheet'
import { LyricsView } from '../components/LyricsView'
import { SentenceView, Transcriptions } from '../components/SentenceView'
import { EntryCard, SegmentCard } from '../components/WordCard'
import * as analyzeLib from '../lib/analyze'
import * as dictionary from '../lib/dictionary'
import ReaderApp from '../reader-app'
import { vi } from './vi'

const SENTENCE_TEXT = '本を読む'
const LYRICS_TEXT = '本を読む\n猫を見る'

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

function stubReaderFetch(restPromise?: Promise<dictionary.RawWord[]>) {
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
      return new Response(JSON.stringify({ languages: [], detected: 'EN-US' }))
    }
    return new Response(JSON.stringify({ text: 'Read a book', provider: 'DeepL' }))
  }) as typeof fetch)
}

describe('Reader memoization and prop stability', () => {
  beforeEach(() => {
    ;(window as unknown as { happyDOM?: { setURL: (url: string) => void } }).happyDOM?.setURL('http://localhost:3000/')
    localStorage.clear()
    stubWideScreen()
    vi.stubGlobal('Worker', MockWorker)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('wraps reader child views in React.memo', () => {
    const memoSymbol = Symbol.for('react.memo')
    expect((SentenceView as unknown as { $$typeof: symbol }).$$typeof).toBe(memoSymbol)
    expect((Transcriptions as unknown as { $$typeof: symbol }).$$typeof).toBe(memoSymbol)
    expect((LyricsView as unknown as { $$typeof: symbol }).$$typeof).toBe(memoSymbol)
    expect((KanjiDetails as unknown as { $$typeof: symbol }).$$typeof).toBe(memoSymbol)
    expect((SegmentCard as unknown as { $$typeof: symbol }).$$typeof).toBe(memoSymbol)
    expect((EntryCard as unknown as { $$typeof: symbol }).$$typeof).toBe(memoSymbol)
  })

  it('skips wordsWithKanji, transcriptions, and child view re-renders while typing in sentence mode', async () => {
    stubReaderFetch()
    const wordsWithKanjiSpy = vi.spyOn(dictionary, 'wordsWithKanji')
    const transcriptionsSpy = vi.spyOn(analyzeLib, 'transcriptions')
    const sentenceRenderSpy = vi.spyOn(SentenceView as unknown as { type: (...args: any[]) => any }, 'type')
    const transcriptionsRenderSpy = vi.spyOn(Transcriptions as unknown as { type: (...args: any[]) => any }, 'type')
    const kanjiDetailsRenderSpy = vi.spyOn(KanjiDetails as unknown as { type: (...args: any[]) => any }, 'type')
    const segmentCardRenderSpy = vi.spyOn(SegmentCard as unknown as { type: (...args: any[]) => any }, 'type')

    window.history.replaceState(null, '', `/?q=${encodeURIComponent(SENTENCE_TEXT)}`)
    render(<ReaderApp title="Reader" />)

    await screen.findByRole('heading', { name: 'Words' })
    await screen.findByRole('complementary', { name: 'Kanji' })

    // Reset counters after initial load and debounced analysis settle
    wordsWithKanjiSpy.mockClear()
    transcriptionsSpy.mockClear()
    sentenceRenderSpy.mockClear()
    transcriptionsRenderSpy.mockClear()
    kanjiDetailsRenderSpy.mockClear()
    segmentCardRenderSpy.mockClear()

    const textarea = screen.getByLabelText('Text to read') as HTMLTextAreaElement

    // Type several keystrokes synchronously (before the 280ms debounce fires)
    await act(async () => {
      fireEvent.change(textarea, { target: { value: `${SENTENCE_TEXT}あ` } })
      fireEvent.change(textarea, { target: { value: `${SENTENCE_TEXT}あい` } })
      fireEvent.change(textarea, { target: { value: `${SENTENCE_TEXT}あいう` } })
    })

    expect(textarea.value).toBe(`${SENTENCE_TEXT}あいう`)
    expect(wordsWithKanjiSpy).toHaveBeenCalledTimes(0)
    expect(transcriptionsSpy).toHaveBeenCalledTimes(0)
    expect(sentenceRenderSpy).toHaveBeenCalledTimes(0)
    expect(transcriptionsRenderSpy).toHaveBeenCalledTimes(0)
    expect(kanjiDetailsRenderSpy).toHaveBeenCalledTimes(0)
    expect(segmentCardRenderSpy).toHaveBeenCalledTimes(0)
  })

  it('skips wordsWithKanji, transcriptions, and LyricsView/KanjiDetails re-renders while typing in lyrics mode', async () => {
    stubReaderFetch()
    const wordsWithKanjiSpy = vi.spyOn(dictionary, 'wordsWithKanji')
    const transcriptionsSpy = vi.spyOn(analyzeLib, 'transcriptions')
    const lyricsRenderSpy = vi.spyOn(LyricsView as unknown as { type: (...args: any[]) => any }, 'type')
    const kanjiDetailsRenderSpy = vi.spyOn(KanjiDetails as unknown as { type: (...args: any[]) => any }, 'type')

    window.history.replaceState(null, '', `/?q=${encodeURIComponent(LYRICS_TEXT)}`)
    render(<ReaderApp title="Reader" />)

    await screen.findByRole('list', { name: 'Lyrics' })
    await screen.findByRole('complementary', { name: 'Kanji' })

    wordsWithKanjiSpy.mockClear()
    transcriptionsSpy.mockClear()
    lyricsRenderSpy.mockClear()
    kanjiDetailsRenderSpy.mockClear()

    const textarea = screen.getByLabelText('Text to read') as HTMLTextAreaElement

    await act(async () => {
      fireEvent.change(textarea, { target: { value: `${LYRICS_TEXT}あ` } })
      fireEvent.change(textarea, { target: { value: `${LYRICS_TEXT}あい` } })
    })

    expect(wordsWithKanjiSpy).toHaveBeenCalledTimes(0)
    expect(transcriptionsSpy).toHaveBeenCalledTimes(0)
    expect(lyricsRenderSpy).toHaveBeenCalledTimes(0)
    expect(kanjiDetailsRenderSpy).toHaveBeenCalledTimes(0)
  })

  it('does not invoke wordsWithKanji or re-render KanjiDetails when selecting words while panelKanji is unchanged', async () => {
    stubReaderFetch()
    const wordsWithKanjiSpy = vi.spyOn(dictionary, 'wordsWithKanji')
    const kanjiDetailsRenderSpy = vi.spyOn(KanjiDetails as unknown as { type: (...args: any[]) => any }, 'type')
    const segmentCardRenderSpy = vi.spyOn(SegmentCard as unknown as { type: (...args: any[]) => any }, 'type')

    window.history.replaceState(null, '', `/?q=${encodeURIComponent(SENTENCE_TEXT)}`)
    render(<ReaderApp title="Reader" />)

    await screen.findByRole('heading', { name: 'Words' })
    await screen.findByRole('complementary', { name: 'Kanji' })

    wordsWithKanjiSpy.mockClear()
    kanjiDetailsRenderSpy.mockClear()
    segmentCardRenderSpy.mockClear()

    // Click a word button in SentenceView (読む renders with furigana/romaji as 読(よ)むyomu)
    const wordButtons = screen.getAllByRole('button', { pressed: false }).filter((b) => b.textContent?.includes('yomu'))
    expect(wordButtons.length).toBeGreaterThan(0)

    await act(async () => {
      fireEvent.click(wordButtons[0]!)
    })

    expect(wordsWithKanjiSpy).toHaveBeenCalledTimes(0)
    expect(kanjiDetailsRenderSpy).toHaveBeenCalledTimes(0)
    // Only the newly highlighted SegmentCard (1 of 3) should re-render
    expect(segmentCardRenderSpy).toHaveBeenCalledTimes(1)
  })

  it('does not invoke wordsWithKanji or re-render KanjiDetails when selecting words in lyrics mode while panelKanji is unchanged', async () => {
    stubReaderFetch()
    const wordsWithKanjiSpy = vi.spyOn(dictionary, 'wordsWithKanji')
    const kanjiDetailsRenderSpy = vi.spyOn(KanjiDetails as unknown as { type: (...args: any[]) => any }, 'type')

    window.history.replaceState(null, '', `/?q=${encodeURIComponent(LYRICS_TEXT)}`)
    render(<ReaderApp title="Reader" />)

    await screen.findByRole('list', { name: 'Lyrics' })
    await screen.findByRole('complementary', { name: 'Kanji' })

    wordsWithKanjiSpy.mockClear()
    kanjiDetailsRenderSpy.mockClear()

    // Click a word button in LyricsView (猫 renders with furigana as 猫(ねこ))
    const catButton = screen.getAllByRole('button', { pressed: false }).find((b) => b.textContent?.includes('猫'))
    expect(catButton).toBeDefined()

    await act(async () => {
      fireEvent.click(catButton!)
    })

    expect(wordsWithKanjiSpy).toHaveBeenCalledTimes(0)
    expect(kanjiDetailsRenderSpy).toHaveBeenCalledTimes(0)
  })

  it('updates KanjiDetails example words when dictVersion increments after loadRest adds words', async () => {
    // Ensure core dictionary has loaded at least once
    stubReaderFetch()
    await dictionary.loadCore()

    const wordsWithKanjiSpy = vi.spyOn(dictionary, 'wordsWithKanji')
    const kanjiDetailsRenderSpy = vi.spyOn(KanjiDetails as unknown as { type: (...args: any[]) => any }, 'type')
    const onKanji = vi.fn()

    let rerender!: ReturnType<typeof render>['rerender']
    await act(async () => {
      const rendered = render(<KanjiDetails char="本" dictVersion={1} onKanji={onKanji} />)
      rerender = rendered.rerender
    })

    expect(wordsWithKanjiSpy).toHaveBeenCalledTimes(1)
    expect(kanjiDetailsRenderSpy).toHaveBeenCalledTimes(1)

    // Re-rendering with unchanged props skips KanjiDetails completely
    await act(async () => {
      rerender(<KanjiDetails char="本" dictVersion={1} onKanji={onKanji} />)
    })
    expect(wordsWithKanjiSpy).toHaveBeenCalledTimes(1)
    expect(kanjiDetailsRenderSpy).toHaveBeenCalledTimes(1)

    // Simulate loadRest adding a new uncommon word containing 本, followed by dictVersion increment
    const uniqueReading = 'ほんばこテスト'
    dictionary.addWords([[['本箱'], [uniqueReading], [[['noun'], ['bookcase test'], []]], 1, 'N5']])

    await act(async () => {
      rerender(<KanjiDetails char="本" dictVersion={2} onKanji={onKanji} />)
    })

    await waitFor(() => {
      expect(screen.getByText(uniqueReading)).toBeInTheDocument()
    })
    expect(wordsWithKanjiSpy).toHaveBeenCalledTimes(2)
    expect(kanjiDetailsRenderSpy).toHaveBeenCalledTimes(2)

    // Subsequent re-render with the same dictVersion remains memoized
    await act(async () => {
      rerender(<KanjiDetails char="本" dictVersion={2} onKanji={onKanji} />)
    })
    expect(wordsWithKanjiSpy).toHaveBeenCalledTimes(2)
    expect(kanjiDetailsRenderSpy).toHaveBeenCalledTimes(2)
  })
})
