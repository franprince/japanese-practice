import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { IpadicFeatures } from 'kuromoji'
import type { ReactNode } from 'react'
import { LiveAnnouncerProvider } from '@/components/ui/live-region'
import { I18nProvider } from '@/lib/i18n'
import { analyze, readingLines } from '../lib/analyze'
import * as dictionary from '../lib/dictionary'
import * as languages from '../lib/languages'
import * as spotify from '../lib/spotify'
import { READER_STORAGE_KEYS } from '../lib/storage'
import * as tokenizer from '../lib/tokenizer'
import * as translateLib from '../lib/translate'
import ReaderApp from '../reader-app'
import { vi } from './vi'

function Wrapper({ children }: { children: ReactNode }) {
  return (
    <I18nProvider initialLang="en">
      <LiveAnnouncerProvider>{children}</LiveAnnouncerProvider>
    </I18nProvider>
  )
}

function setUrl(url: string) {
  const win = window as unknown as { happyDOM?: { setURL: (next: string) => void } }
  win.happyDOM?.setURL(url)
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function makeToken(surface: string, pos: string, reading: string, basic = surface, detail = '一般'): IpadicFeatures {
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

function mockConfiguredLanguages() {
  return vi.spyOn(languages, 'detectLanguages').mockResolvedValue({
    languages: [{ code: 'EN-US', name: 'English (American)' }],
    detected: 'EN-US',
    translationConfigured: true,
  })
}

const nativeSetTimeout = globalThis.setTimeout

function trackTimeoutDelays() {
  const recorded: number[] = []
  const wrapped = ((
    handler: TimerHandler,
    timeout?: number,
    ...args: unknown[]
  ) => {
    recorded.push(typeof timeout === 'number' ? timeout : 0)
    return nativeSetTimeout(handler, timeout, ...args)
  }) as typeof setTimeout
  vi.stubGlobal('setTimeout', wrapped)
  return {
    recorded,
    restore() {
      vi.stubGlobal('setTimeout', nativeSetTimeout)
    },
  }
}

describe('ReaderApp translation decoupling and discrete-action timer bypass', () => {
  beforeEach(() => {
    setUrl('http://localhost:3000/analyzer')
    localStorage.clear()
    sessionStorage.clear()
    languages.resetLanguageCacheForTests()
    dictionary.resetDictionary()
    tokenizer.resetTokenizerForTests()
    spotify.resetSpotifyCacheForTests()
    translateLib.resetTranslateCacheForTests()
    vi.spyOn(window.history, 'replaceState').mockImplementation(() => {})
  })

  afterEach(() => {
    cleanup()
    setUrl('http://localhost:3000/analyzer')
    localStorage.clear()
    sessionStorage.clear()
    languages.resetLanguageCacheForTests()
    dictionary.resetDictionary()
    tokenizer.resetTokenizerForTests()
    spotify.resetSpotifyCacheForTests()
    translateLib.resetTranslateCacheForTests()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('starts translation immediately on ?q= URL load while loadCore() and warmUp() remain pending', async () => {
    setUrl('http://localhost:3000/analyzer?q=%E7%A7%81%E3%81%AF%E6%9C%AC%E3%82%92%E8%AA%AD%E3%82%80')
    mockConfiguredLanguages()

    const pendingCore = deferred<dictionary.Meta>()
    const pendingWarmUp = deferred<undefined>()
    vi.spyOn(dictionary, 'loadCore').mockReturnValue(pendingCore.promise)
    vi.spyOn(dictionary, 'loadRest').mockResolvedValue(0)
    vi.spyOn(tokenizer, 'warmUp').mockReturnValue(pendingWarmUp.promise)
    const tokenizeSpy = vi.spyOn(tokenizer, 'tokenize').mockResolvedValue([
      makeToken('私', '名詞', 'ワタシ'),
      makeToken('は', '助詞', 'ハ', 'は', '係助詞'),
      makeToken('本', '名詞', 'ホン'),
      makeToken('を', '助詞', 'ヲ', 'を', '格助詞'),
      makeToken('読む', '動詞', 'ヨム'),
    ])
    const translateSpy = vi.spyOn(translateLib, 'translate').mockResolvedValue({
      text: 'I read a book.',
      provider: 'DeepL',
    })

    const { recorded } = trackTimeoutDelays()
    const startedAt = performance.now()

    render(<ReaderApp title="Text Analyzer" />, { wrapper: Wrapper })

    await waitFor(() => {
      expect(translateSpy).toHaveBeenCalledTimes(1)
    })
    const translateElapsedMs = performance.now() - startedAt

    // Translation started while both loadCore() and warmUp() were still unresolved.
    expect(translateSpy).toHaveBeenCalledWith('私は本を読む', 'EN-US', expect.any(AbortSignal))
    expect(tokenizeSpy).not.toHaveBeenCalled()
    expect(recorded).toContain(0)
    expect(recorded).not.toContain(900)
    expect(recorded).not.toContain(280)
    expect(translateElapsedMs).toBeLessThan(850)

    // Once bootstrap finishes, analysis also starts with 0 ms delay and displays the already-ready translation.
    recorded.length = 0
    await act(async () => {
      pendingCore.resolve({ words: 'test', kanji: 'test', restCount: 0 })
      pendingWarmUp.resolve(undefined)
    })

    await waitFor(() => {
      expect(tokenizeSpy).toHaveBeenCalledWith('私は本を読む')
    })
    expect(recorded).toContain(0)
    expect(recorded).not.toContain(280)
    expect(await screen.findByText('I read a book.')).toBeInTheDocument()
  })

  it('triggers translation and analysis with 0 ms debounce on example chip click, recent chip click, toolbar paste, and native paste', async () => {
    mockConfiguredLanguages()
    vi.spyOn(dictionary, 'loadCore').mockResolvedValue({ words: 'test', kanji: 'test', restCount: 0 })
    vi.spyOn(dictionary, 'loadRest').mockResolvedValue(0)
    vi.spyOn(tokenizer, 'warmUp').mockResolvedValue(undefined)
    const tokenizeSpy = vi.spyOn(tokenizer, 'tokenize').mockResolvedValue([makeToken('猫', '名詞', 'ネコ')])
    const translateSpy = vi.spyOn(translateLib, 'translate').mockResolvedValue({
      text: 'Cat',
      provider: 'DeepL',
    })

    // Seed a recent chip so we can test both recent and example chips.
    localStorage.setItem(READER_STORAGE_KEYS.history, JSON.stringify(['猫を見る']))

    render(<ReaderApp title="Text Analyzer" />, { wrapper: Wrapper })

    // 1. Recent chip click -> 0 ms delay for both translation and analysis.
    const recentChip = await screen.findByRole('button', { name: '猫を見る' })
    const { recorded } = trackTimeoutDelays()
    const recentStart = performance.now()
    fireEvent.click(recentChip)

    await waitFor(() => {
      expect(translateSpy).toHaveBeenCalledWith('猫を見る', 'EN-US', expect.any(AbortSignal))
      expect(tokenizeSpy).toHaveBeenCalledWith('猫を見る')
    })
    expect(performance.now() - recentStart).toBeLessThan(850)
    expect(recorded).toContain(0)
    expect(recorded).not.toContain(280)
    expect(recorded).not.toContain(900)

    // Clear and switch to Examples tab -> 2. Example chip click -> 0 ms delay.
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    fireEvent.click(screen.getByRole('button', { name: 'Examples' }))
    recorded.length = 0
    translateSpy.mockClear()
    tokenizeSpy.mockClear()

    const exampleChip = screen.getByRole('button', { name: /私は昨日/ })
    const exampleStart = performance.now()
    fireEvent.click(exampleChip)

    await waitFor(() => {
      expect(translateSpy).toHaveBeenCalledTimes(1)
      expect(tokenizeSpy).toHaveBeenCalledTimes(1)
    })
    expect(performance.now() - exampleStart).toBeLessThan(850)
    expect(recorded).toContain(0)
    expect(recorded).not.toContain(280)
    expect(recorded).not.toContain(900)

    // 3. Toolbar paste button -> 0 ms delay.
    Object.defineProperty(navigator, 'clipboard', {
      value: { readText: vi.fn().mockResolvedValue('犬が走る') },
      configurable: true,
    })
    recorded.length = 0
    translateSpy.mockClear()
    tokenizeSpy.mockClear()

    const pasteStart = performance.now()
    fireEvent.click(screen.getByRole('button', { name: 'Paste' }))

    await waitFor(() => {
      expect(translateSpy).toHaveBeenCalledWith('犬が走る', 'EN-US', expect.any(AbortSignal))
      expect(tokenizeSpy).toHaveBeenCalledWith('犬が走る')
    })
    expect(performance.now() - pasteStart).toBeLessThan(850)
    expect(recorded).toContain(0)
    expect(recorded).not.toContain(280)
    expect(recorded).not.toContain(900)

    // 4. Native textarea paste -> 0 ms delay.
    recorded.length = 0
    translateSpy.mockClear()
    tokenizeSpy.mockClear()

    const textarea = screen.getByLabelText('Text to read')
    const nativePasteStart = performance.now()
    fireEvent.paste(textarea)
    fireEvent.change(textarea, { target: { value: '鳥が飛ぶ' } })

    await waitFor(() => {
      expect(translateSpy).toHaveBeenCalledWith('鳥が飛ぶ', 'EN-US', expect.any(AbortSignal))
      expect(tokenizeSpy).toHaveBeenCalledWith('鳥が飛ぶ')
    })
    expect(performance.now() - nativePasteStart).toBeLessThan(850)
    expect(recorded).toContain(0)
    expect(recorded).not.toContain(280)
    expect(recorded).not.toContain(900)
  })

  it('debounces typing by 280 ms for analysis and 900 ms for translation, resets after discrete actions, and aborts stale requests', async () => {
    mockConfiguredLanguages()
    vi.spyOn(dictionary, 'loadCore').mockResolvedValue({ words: 'test', kanji: 'test', restCount: 0 })
    vi.spyOn(dictionary, 'loadRest').mockResolvedValue(0)
    vi.spyOn(tokenizer, 'warmUp').mockResolvedValue(undefined)
    const tokenizeSpy = vi.spyOn(tokenizer, 'tokenize').mockResolvedValue([makeToken('猫', '名詞', 'ネコ')])

    const pendingFirst = deferred<translateLib.Translated>()
    let firstSignal: AbortSignal | undefined
    const translateSpy = vi.spyOn(translateLib, 'translate').mockImplementation((text, _to, signal) => {
      if (text === '猫') {
        firstSignal = signal
        return pendingFirst.promise
      }
      return Promise.resolve({ text: 'Dog', provider: 'DeepL' })
    })

    render(<ReaderApp title="Text Analyzer" />, { wrapper: Wrapper })

    // First perform a discrete action (example chip) to verify subsequent typing resets the flag.
    fireEvent.click(screen.getByRole('button', { name: /私は昨日/ }))
    await waitFor(() => expect(tokenizeSpy).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(translateSpy).toHaveBeenCalledTimes(1))

    tokenizeSpy.mockClear()
    translateSpy.mockClear()
    const { recorded } = trackTimeoutDelays()

    const textarea = screen.getByLabelText('Text to read')
    fireEvent.change(textarea, { target: { value: '猫' } })

    // Must schedule 280 ms for analysis and 900 ms for translation (not 0 ms).
    expect(recorded).toContain(280)
    expect(recorded).toContain(900)

    // Before 280 ms neither tokenize nor translate has fired.
    await new Promise((r) => nativeSetTimeout(r, 120))
    expect(tokenizeSpy).not.toHaveBeenCalled()
    expect(translateSpy).not.toHaveBeenCalled()

    // After 280 ms tokenize fires, while translate is still waiting for 900 ms.
    await waitFor(() => expect(tokenizeSpy).toHaveBeenCalledWith('猫'), { timeout: 600 })
    expect(translateSpy).not.toHaveBeenCalled()

    // After 900 ms translate fires.
    await waitFor(() => expect(translateSpy).toHaveBeenCalledWith('猫', 'EN-US', expect.any(AbortSignal)), {
      timeout: 1200,
    })
    expect(firstSignal?.aborted).toBe(false)

    // Further typing aborts the in-flight translation request.
    fireEvent.change(textarea, { target: { value: '犬' } })
    expect(firstSignal?.aborted).toBe(true)
  })

  it('never invokes translate() or translateLines() for English input or Spotify URLs, and translates resolved Spotify titles with 0 ms delay', async () => {
    mockConfiguredLanguages()
    vi.spyOn(dictionary, 'loadCore').mockResolvedValue({ words: 'test', kanji: 'test', restCount: 0 })
    vi.spyOn(dictionary, 'loadRest').mockResolvedValue(0)
    vi.spyOn(dictionary, 'searchEnglishAsync').mockResolvedValue([])
    vi.spyOn(tokenizer, 'warmUp').mockResolvedValue(undefined)
    vi.spyOn(tokenizer, 'tokenize').mockResolvedValue([makeToken('花鬘', '名詞', 'ハナカズラ')])

    const translateSpy = vi.spyOn(translateLib, 'translate').mockResolvedValue({
      text: 'Flower crown',
      provider: 'DeepL',
    })
    const translateLinesSpy = vi.spyOn(translateLib, 'translateLines').mockResolvedValue({
      text: 'Line 1\nLine 2',
      provider: 'DeepL',
    })

    const pendingSpotify = deferred<spotify.SpotifyInfo>()
    vi.spyOn(spotify, 'fetchSpotifyInfo').mockReturnValue(pendingSpotify.promise)

    render(<ReaderApp title="Text Analyzer" />, { wrapper: Wrapper })

    // 1. English input via example chip (discrete) -> zero translation calls.
    fireEvent.click(screen.getByRole('button', { name: /to remember/i }))
    await new Promise((r) => nativeSetTimeout(r, 80))
    expect(translateSpy).not.toHaveBeenCalled()
    expect(translateLinesSpy).not.toHaveBeenCalled()

    // 2. Spotify URL -> zero translation calls while loading.
    const textarea = screen.getByLabelText('Text to read')
    fireEvent.change(textarea, {
      target: { value: 'https://open.spotify.com/track/2hoKhipu6bG2FpYDXLUk7v' },
    })
    await new Promise((r) => nativeSetTimeout(r, 80))
    expect(translateSpy).not.toHaveBeenCalled()
    expect(translateLinesSpy).not.toHaveBeenCalled()

    // 3. Resolving Spotify metadata inserts the title as a discrete action -> 0 ms translation delay.
    const { recorded } = trackTimeoutDelays()
    await act(async () => {
      pendingSpotify.resolve({ title: '花鬘', artist: '植田真梨恵' })
    })
    await waitFor(() => {
      expect(translateSpy).toHaveBeenCalledWith('花鬘', 'EN-US', expect.any(AbortSignal))
    })
    expect(recorded).not.toContain(900)
  })

  it('sends identical newline-split lines to translateLines() as readingLines(result.segments) produces, including glyph normalization', async () => {
    setUrl('http://localhost:3000/analyzer?q=' + encodeURIComponent('步いてたら\r\n\r\n届かない场所へ'))
    mockConfiguredLanguages()

    const pendingCore = deferred<dictionary.Meta>()
    const pendingWarmUp = deferred<undefined>()
    vi.spyOn(dictionary, 'loadCore').mockReturnValue(pendingCore.promise)
    vi.spyOn(dictionary, 'loadRest').mockResolvedValue(0)
    vi.spyOn(tokenizer, 'warmUp').mockReturnValue(pendingWarmUp.promise)

    const mockTokens: IpadicFeatures[] = [
      makeToken('歩いてたら', '動詞', 'アルイテタラ'),
      makeToken('\n\n', '記号', '\n\n', '\n\n', '空白'),
      makeToken('届かない場所へ', '名詞', 'トドカナイバショヘ'),
    ]
    vi.spyOn(tokenizer, 'tokenize').mockResolvedValue(mockTokens)

    const translateSpy = vi.spyOn(translateLib, 'translate').mockResolvedValue({
      text: 'unused',
      provider: 'DeepL',
    })
    const translateLinesSpy = vi.spyOn(translateLib, 'translateLines').mockResolvedValue({
      text: 'While walking\n\nTo an unreachable place',
      provider: 'DeepL',
      lines: ['While walking', '', 'To an unreachable place'],
    })

    render(<ReaderApp title="Text Analyzer" />, { wrapper: Wrapper })

    await waitFor(() => {
      expect(translateLinesSpy).toHaveBeenCalledTimes(1)
    })
    expect(translateSpy).not.toHaveBeenCalled()

    const expectedLines = readingLines(analyze(mockTokens)).map((line) => line.text)
    expect(expectedLines).toEqual(['歩いてたら', '', '届かない場所へ'])
    expect(translateLinesSpy).toHaveBeenCalledWith(expectedLines, 'EN-US', expect.any(AbortSignal))

    // Once analysis resolves, LyricsView renders with the already-completed translation.
    await act(async () => {
      pendingCore.resolve({ words: 'test', kanji: 'test', restCount: 0 })
      pendingWarmUp.resolve(undefined)
    })
    expect(await screen.findByText('While walking')).toBeInTheDocument()
  })

  it('preserves translationConfigured === false gating and does not call translate()', async () => {
    setUrl('http://localhost:3000/analyzer?q=%E7%8C%AB')
    vi.spyOn(languages, 'detectLanguages').mockResolvedValue({
      languages: [],
      detected: 'EN-US',
      translationConfigured: false,
    })
    vi.spyOn(dictionary, 'loadCore').mockResolvedValue({ words: 'test', kanji: 'test', restCount: 0 })
    vi.spyOn(dictionary, 'loadRest').mockResolvedValue(0)
    vi.spyOn(tokenizer, 'warmUp').mockResolvedValue(undefined)
    vi.spyOn(tokenizer, 'tokenize').mockResolvedValue([makeToken('猫', '名詞', 'ネコ')])
    const translateSpy = vi.spyOn(translateLib, 'translate')

    render(<ReaderApp title="Text Analyzer" />, { wrapper: Wrapper })

    await waitFor(() => {
      const messages = screen.getAllByText('Automatic translation is unavailable here.')
      expect(messages.some((message) => message.closest('[aria-live="polite"]'))).toBe(true)
      expect(messages.some((message) => !message.closest('[aria-live]'))).toBe(true)
    })
    expect(translateSpy).not.toHaveBeenCalled()
  })

  it('triggers romaji chip translation, mode switches, and manual translation retries with 0 ms delay', async () => {
    mockConfiguredLanguages()
    vi.spyOn(dictionary, 'loadCore').mockResolvedValue({ words: 'test', kanji: 'test', restCount: 0 })
    vi.spyOn(dictionary, 'loadRest').mockResolvedValue(0)
    vi.spyOn(tokenizer, 'warmUp').mockResolvedValue(undefined)
    const tokenizeSpy = vi.spyOn(tokenizer, 'tokenize').mockResolvedValue([
      makeToken('わたし', '名詞', 'ワタシ'),
    ])
    const translateSpy = vi.spyOn(translateLib, 'translate')
      .mockImplementationOnce(() => Promise.reject(new translateLib.TranslationError('Timeout', 'timeout', true)))
      .mockResolvedValue({ text: 'I want to eat sushi.', provider: 'DeepL' })

    render(<ReaderApp title="Text Analyzer" />, { wrapper: Wrapper })

    const { recorded } = trackTimeoutDelays()
    fireEvent.click(screen.getByRole('button', { name: /watashi wa sushi ga tabetai desu/i }))

    await waitFor(() => {
      expect(translateSpy).toHaveBeenCalledTimes(1)
    })
    expect(translateSpy.mock.calls[0]?.[0]).toContain('わたし')
    expect(recorded).not.toContain(900)
    expect(recorded).not.toContain(280)

    // Manual translation retry runs with 0 ms delay.
    const retryButton = await screen.findByRole('button', { name: 'Retry' })
    recorded.length = 0
    fireEvent.click(retryButton)
    await waitFor(() => {
      expect(translateSpy).toHaveBeenCalledTimes(2)
    })
    expect(recorded).not.toContain(900)
    expect(await screen.findByText('I want to eat sushi.')).toBeInTheDocument()

    // Mode switch to Japanese runs analysis and translation with 0 ms delay.
    recorded.length = 0
    tokenizeSpy.mockClear()
    translateSpy.mockClear()
    fireEvent.click(screen.getByRole('radio', { name: 'Japanese' }))
    await waitFor(() => {
      expect(tokenizeSpy).toHaveBeenCalledWith('watashi wa sushi ga tabetai desu')
      expect(translateSpy).toHaveBeenCalledWith('watashi wa sushi ga tabetai desu', 'EN-US', expect.any(AbortSignal))
    })
    expect(recorded).not.toContain(280)
    expect(recorded).not.toContain(900)
  })
})
