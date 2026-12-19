import { readFileSync } from 'node:fs'
import { LiveAnnouncerProvider } from '@/components/ui/live-region'
import { I18nProvider } from '@/lib/i18n'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import * as dictionary from '../lib/dictionary'
import * as languages from '../lib/languages'
import { commonWordTuples, type CommonWordTuple } from '../lib/lexicon'
import * as tokenizer from '../lib/tokenizer'
import ReaderApp from '../reader-app'
import { vi } from './vi'

function setUrl(url: string) {
  const win = window as unknown as { happyDOM?: { setURL: (next: string) => void } }
  win.happyDOM?.setURL(url)
}

class FakeWorker {
  static instances: FakeWorker[] = []
  onmessage: ((e: MessageEvent) => void) | null = null
  onerror: ((e: ErrorEvent) => void) | null = null
  onmessageerror: ((e: MessageEvent) => void) | null = null
  terminated = false
  messages: Array<Record<string, unknown>> = []

  constructor() {
    FakeWorker.instances.push(this)
  }

  postMessage(data: Record<string, unknown>) {
    this.messages.push(data)
  }

  terminate() {
    this.terminated = true
  }
}

beforeEach(() => {
  localStorage.clear()
  setUrl('http://localhost/analyzer')
  dictionary.resetDictionary()
  tokenizer.resetTokenizerForTests()
  FakeWorker.instances = []
})

afterEach(() => {
  cleanup()
  tokenizer.setTokenizerTimeoutForTests(undefined)
  tokenizer.resetTokenizerForTests()
  dictionary.resetDictionary()
  localStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function mockLanguages() {
  return spyOn(languages, 'detectLanguages').mockResolvedValue({
    languages: [],
    detected: 'EN-US',
    translationConfigured: false,
  })
}

describe('ReaderApp lazy dictionary & Kuromoji bootstrap and restCount gating', () => {
  it('does not call loadCore, loadRest, or warmUp on idle mount and hides the loading progressbar', async () => {
    const loadCoreSpy = spyOn(dictionary, 'loadCore').mockResolvedValue({
      words: 'JMdict common',
      kanji: 'KANJIDIC2',
      restCount: 0,
    })
    const loadRestSpy = spyOn(dictionary, 'loadRest').mockResolvedValue(0)
    const warmUpSpy = spyOn(tokenizer, 'warmUp').mockResolvedValue(undefined)
    mockLanguages()

    const { container } = render(
      <I18nProvider initialLang="en">
        <ReaderApp title="Text Analyzer" />
      </I18nProvider>,
    )

    expect(container.querySelector('[role="progressbar"]') === null).toBe(true)
    await new Promise<void>((resolve) => setTimeout(resolve, 20))
    expect(loadCoreSpy).not.toHaveBeenCalled()
    expect(loadRestSpy).not.toHaveBeenCalled()
    expect(warmUpSpy).not.toHaveBeenCalled()
    expect(container.querySelector('[role="progressbar"]') === null).toBe(true)
  })

  it('triggers loadCore without warmUp in English mode or for English input', async () => {
    setUrl('http://localhost/analyzer?q=remember&m=english')
    const loadCoreSpy = spyOn(dictionary, 'loadCore').mockResolvedValue({
      words: 'JMdict common',
      kanji: 'KANJIDIC2',
      restCount: 0,
    })
    const loadRestSpy = spyOn(dictionary, 'loadRest').mockResolvedValue(0)
    spyOn(dictionary, 'searchEnglishAsync').mockResolvedValue([])
    const warmUpSpy = spyOn(tokenizer, 'warmUp').mockResolvedValue(undefined)
    mockLanguages()

    const { container } = render(
      <I18nProvider initialLang="en">
        <ReaderApp title="Text Analyzer" />
      </I18nProvider>,
    )

    await waitFor(() => {
      expect(loadCoreSpy).toHaveBeenCalledTimes(1)
      expect(container.querySelector('[role="progressbar"]') === null).toBe(true)
    })
    expect(loadRestSpy).not.toHaveBeenCalled()
    expect(warmUpSpy).not.toHaveBeenCalled()
  })

  it('triggers loadCore without warmUp when opened with a ?kanji= deep link', async () => {
    setUrl('http://localhost/analyzer?kanji=%E6%9C%AC')
    const loadCoreSpy = spyOn(dictionary, 'loadCore').mockResolvedValue({
      words: 'JMdict common',
      kanji: 'KANJIDIC2',
      restCount: 0,
    })
    const loadRestSpy = spyOn(dictionary, 'loadRest').mockResolvedValue(0)
    const warmUpSpy = spyOn(tokenizer, 'warmUp').mockResolvedValue(undefined)
    mockLanguages()

    const { container } = render(
      <I18nProvider initialLang="en">
        <ReaderApp title="Text Analyzer" />
      </I18nProvider>,
    )

    await waitFor(() => {
      expect(loadCoreSpy).toHaveBeenCalledTimes(1)
      expect(container.querySelector('[role="progressbar"]') === null).toBe(true)
    })
    expect(loadRestSpy).not.toHaveBeenCalled()
    expect(warmUpSpy).not.toHaveBeenCalled()
  })

  it('calls loadRest when meta.restCount > 0 or restCount is omitted once dictionary is needed', async () => {
    setUrl('http://localhost/analyzer?q=remember&m=english')
    const loadRestSpy = spyOn(dictionary, 'loadRest').mockResolvedValue(10)
    spyOn(dictionary, 'searchEnglishAsync').mockResolvedValue([])
    spyOn(tokenizer, 'warmUp').mockResolvedValue(undefined)
    mockLanguages()

    const loadCoreWithRest = spyOn(dictionary, 'loadCore').mockResolvedValue({
      words: 'JMdict full',
      kanji: 'KANJIDIC2',
      restCount: 10,
    })

    const first = render(
      <I18nProvider initialLang="en">
        <ReaderApp title="Text Analyzer" />
      </I18nProvider>,
    )

    await waitFor(() => {
      expect(loadRestSpy).toHaveBeenCalledTimes(1)
    })
    first.unmount()
    loadCoreWithRest.mockRestore()

    spyOn(dictionary, 'loadCore').mockResolvedValue({
      words: 'JMdict legacy',
      kanji: 'KANJIDIC2',
    })

    render(
      <I18nProvider initialLang="en">
        <ReaderApp title="Text Analyzer" />
      </I18nProvider>,
    )

    await waitFor(() => {
      expect(loadRestSpy).toHaveBeenCalledTimes(2)
    })
  })

  it('triggers loadCore and warmUp once on Japanese input, shows progressbar until ready, and analyzes text', async () => {
    const loadCoreSpy = spyOn(dictionary, 'loadCore').mockResolvedValue({
      words: 'JMdict common',
      kanji: 'KANJIDIC2',
      restCount: 0,
    })
    spyOn(dictionary, 'loadRest').mockResolvedValue(0)
    mockLanguages()

    let resolveWarmUp!: () => void
    const warmUpSpy = spyOn(tokenizer, 'warmUp').mockImplementation(
      () => new Promise<undefined>((resolve) => { resolveWarmUp = () => resolve(undefined) }),
    )
    const tokenizeSpy = spyOn(tokenizer, 'tokenize').mockResolvedValue([
      {
        word_id: 1,
        word_type: 'KNOWN',
        word_position: 1,
        surface_form: '猫',
        pos: '名詞',
        pos_detail_1: '一般',
        pos_detail_2: '*',
        pos_detail_3: '*',
        conjugated_type: '*',
        conjugated_form: '*',
        basic_form: '猫',
        reading: 'ネコ',
        pronunciation: 'ネコ',
      },
    ])

    const { container } = render(
      <I18nProvider initialLang="en">
        <ReaderApp title="Text Analyzer" />
      </I18nProvider>,
    )

    expect(container.querySelector('[role="progressbar"]') === null).toBe(true)
    expect(loadCoreSpy).not.toHaveBeenCalled()
    expect(warmUpSpy).not.toHaveBeenCalled()

    const textarea = screen.getByLabelText('Text to read')
    fireEvent.change(textarea, { target: { value: '猫' } })

    await waitFor(() => {
      expect(loadCoreSpy).toHaveBeenCalledTimes(1)
      expect(warmUpSpy).toHaveBeenCalledTimes(1)
      expect(container.querySelector('[role="progressbar"]') !== null).toBe(true)
    })

    // Typing more Japanese while warmUp is in flight should not re-trigger loadCore or warmUp.
    fireEvent.change(textarea, { target: { value: '猫を見る' } })
    expect(loadCoreSpy).toHaveBeenCalledTimes(1)
    expect(warmUpSpy).toHaveBeenCalledTimes(1)

    resolveWarmUp()

    await waitFor(() => {
      expect(container.querySelector('[role="progressbar"]') === null).toBe(true)
      expect(tokenizeSpy).toHaveBeenCalled()
    })
  })

  it('triggers loadCore and warmUp when clicking a Japanese example chip', async () => {
    const loadCoreSpy = spyOn(dictionary, 'loadCore').mockResolvedValue({
      words: 'JMdict common',
      kanji: 'KANJIDIC2',
      restCount: 0,
    })
    spyOn(dictionary, 'loadRest').mockResolvedValue(0)
    const warmUpSpy = spyOn(tokenizer, 'warmUp').mockResolvedValue(undefined)
    spyOn(tokenizer, 'tokenize').mockResolvedValue([])
    mockLanguages()

    render(
      <I18nProvider initialLang="en">
        <ReaderApp title="Text Analyzer" />
      </I18nProvider>,
    )

    expect(loadCoreSpy).not.toHaveBeenCalled()
    expect(warmUpSpy).not.toHaveBeenCalled()

    const exampleChip = screen.getByRole('button', { name: /私は昨日/ })
    fireEvent.click(exampleChip)

    await waitFor(() => {
      expect(loadCoreSpy).toHaveBeenCalledTimes(1)
      expect(warmUpSpy).toHaveBeenCalledTimes(1)
    })
  })

  it('triggers loadCore and warmUp when Japanese IME is enabled', async () => {
    const loadCoreSpy = spyOn(dictionary, 'loadCore').mockResolvedValue({
      words: 'JMdict common',
      kanji: 'KANJIDIC2',
      restCount: 0,
    })
    spyOn(dictionary, 'loadRest').mockResolvedValue(0)
    const warmUpSpy = spyOn(tokenizer, 'warmUp').mockResolvedValue(undefined)
    const prepareSpy = spyOn(tokenizer, 'prepareConversion').mockResolvedValue(undefined)
    mockLanguages()

    const { container } = render(
      <I18nProvider initialLang="en">
        <ReaderApp title="Text Analyzer" />
      </I18nProvider>,
    )

    expect(container.querySelector('[role="progressbar"]') === null).toBe(true)
    expect(loadCoreSpy).not.toHaveBeenCalled()
    expect(warmUpSpy).not.toHaveBeenCalled()

    const imeButton = screen.getByRole('button', { name: /Kana IME/i })
    fireEvent.click(imeButton)

    await waitFor(() => {
      expect(loadCoreSpy).toHaveBeenCalledTimes(1)
      expect(warmUpSpy).toHaveBeenCalledTimes(1)
      expect(prepareSpy).toHaveBeenCalledTimes(1)
    })
    // Empty input must not show the results loading skeleton even when IME warms up the tokenizer.
    expect(container.querySelector('[aria-busy="true"]')).toBeNull()
  })

  it('shows corner spinner, LiveRegion, and skeleton card during deferred warm-up and tokenization, then transitions cleanly to SentenceView', async () => {
    spyOn(dictionary, 'loadCore').mockResolvedValue({
      words: 'JMdict common',
      kanji: 'KANJIDIC2',
      restCount: 0,
    })
    spyOn(dictionary, 'loadRest').mockResolvedValue(0)
    mockLanguages()

    let resolveWarmUp!: () => void
    spyOn(tokenizer, 'warmUp').mockImplementation(
      () => new Promise<undefined>((resolve) => { resolveWarmUp = () => resolve(undefined) }),
    )

    let resolveTokenize!: (tokens: Awaited<ReturnType<typeof tokenizer.tokenize>>) => void
    spyOn(tokenizer, 'tokenize').mockImplementation(
      () => new Promise((resolve) => { resolveTokenize = resolve }),
    )

    const { container } = render(
      <I18nProvider initialLang="en">
        <ReaderApp title="Text Analyzer" />
      </I18nProvider>,
    )

    await waitFor(() => {
      expect(container.querySelector('[role="progressbar"]') === null).toBe(true)
    })
    // Idle visit has no results skeleton card.
    expect(container.querySelector('[aria-busy="true"]')).toBeNull()

    const textarea = screen.getByLabelText('Text to read')
    fireEvent.change(textarea, { target: { value: 'watashi wa' } })

    await waitFor(() => {
      expect(container.querySelector('[role="progressbar"]') !== null).toBe(true)
      const liveRegion = container.querySelector('[role="status"][aria-live="polite"]')
      expect(liveRegion?.textContent).toBe('Loading the dictionary')
      const loadingCard = container.querySelector('section[aria-busy="true"]')
      expect(loadingCard !== null).toBe(true)
      expect(loadingCard?.textContent).toContain('Loading the dictionary')
      // Corner LoaderCircle spinner inside the input card's textarea container.
      expect(container.querySelector('.relative > svg.lucide-loader-circle') !== null).toBe(true)
    })

    // Warm-up finishes, then tokenize() starts and stays pending -> switches to "Working".
    resolveWarmUp()

    await waitFor(() => {
      const liveRegion = container.querySelector('[role="status"][aria-live="polite"]')
      expect(liveRegion?.textContent).toBe('Working')
      const loadingCard = container.querySelector('section[aria-busy="true"]')
      expect(loadingCard !== null).toBe(true)
      expect(loadingCard?.textContent).toContain('Working')
    })

    resolveTokenize([
      {
        word_id: 1,
        word_type: 'KNOWN',
        word_position: 1,
        surface_form: '私',
        pos: '名詞',
        pos_detail_1: '代名詞',
        pos_detail_2: '*',
        pos_detail_3: '*',
        conjugated_type: '*',
        conjugated_form: '*',
        basic_form: '私',
        reading: 'ワタシ',
        pronunciation: 'ワタシ',
      },
    ])

    await waitFor(() => {
      expect(container.querySelector('section[aria-busy="true"]') === null).toBe(true)
      expect(container.querySelector('[role="status"][aria-live="polite"]')?.textContent).toBe('')
      expect(screen.getByRole('button', { name: 'ふりがな (Furigana)' })).toBeInTheDocument()
      expect(screen.getAllByRole('button', { name: /私/ }).length).toBeGreaterThanOrEqual(1)
    })
  })

  it('keeps the skeleton card mounted between warm-up finishing and the debounced analysis starting', async () => {
    spyOn(dictionary, 'loadCore').mockResolvedValue({
      words: 'JMdict common',
      kanji: 'KANJIDIC2',
      restCount: 0,
    })
    spyOn(dictionary, 'loadRest').mockResolvedValue(0)
    mockLanguages()

    let resolveWarmUp!: () => void
    spyOn(tokenizer, 'warmUp').mockImplementation(
      () => new Promise<undefined>((resolve) => { resolveWarmUp = () => resolve(undefined) }),
    )
    spyOn(tokenizer, 'tokenize').mockImplementation(() => new Promise(() => {}))

    const { container } = render(
      <I18nProvider initialLang="en">
        <ReaderApp title="Text Analyzer" />
      </I18nProvider>,
    )
    await waitFor(() => {
      expect(container.querySelector('[role="progressbar"]') === null).toBe(true)
    })

    fireEvent.change(screen.getByLabelText('Text to read'), { target: { value: '猫' } })
    await waitFor(() => {
      expect(container.querySelector('section[aria-busy="true"]')?.textContent).toContain('Loading the dictionary')
    })

    await act(async () => {
      resolveWarmUp()
    })
    expect(container.querySelector('[role="progressbar"]') === null).toBe(true)
    expect(container.querySelector('section[aria-busy="true"]')?.textContent).toContain('Working')
  })

  it('keeps the skeleton card mounted for an English query between the dictionary loading and the debounced search starting', async () => {
    let resolveCore!: (meta: Awaited<ReturnType<typeof dictionary.loadCore>>) => void
    spyOn(dictionary, 'loadCore').mockImplementation(
      () => new Promise((resolve) => { resolveCore = resolve }),
    )
    spyOn(dictionary, 'loadRest').mockResolvedValue(0)
    spyOn(dictionary, 'searchEnglishAsync').mockImplementation(() => new Promise(() => {}))
    const warmUpSpy = spyOn(tokenizer, 'warmUp').mockResolvedValue(undefined)
    mockLanguages()

    const { container } = render(
      <I18nProvider initialLang="en">
        <ReaderApp title="Text Analyzer" />
      </I18nProvider>,
    )

    fireEvent.change(screen.getByLabelText('Text to read'), { target: { value: 'to remember' } })
    await waitFor(() => {
      expect(container.querySelector('section[aria-busy="true"]')?.textContent).toContain('Loading the dictionary')
    })

    await act(async () => {
      resolveCore({ words: 'JMdict common', kanji: 'KANJIDIC2', restCount: 0 })
    })
    expect(container.querySelector('[role="progressbar"]') === null).toBe(true)
    expect(container.querySelector('section[aria-busy="true"]')?.textContent).toContain('Working')
    expect(warmUpSpy).not.toHaveBeenCalled()
  })

  it('announces and displays localized loadingDictionary copy in Spanish and Japanese', async () => {
    spyOn(dictionary, 'loadCore').mockResolvedValue({
      words: 'JMdict common',
      kanji: 'KANJIDIC2',
      restCount: 0,
    })
    spyOn(dictionary, 'loadRest').mockResolvedValue(0)
    spyOn(tokenizer, 'warmUp').mockImplementation(() => new Promise(() => {}))
    mockLanguages()

    const esView = render(
      <I18nProvider initialLang="es">
        <ReaderApp title="Analizador de textos" />
      </I18nProvider>,
    )

    const esTextarea = await screen.findByLabelText('Texto para leer')
    await waitFor(() => {
      expect(esView.container.querySelector('[role="progressbar"]') === null).toBe(true)
    })
    fireEvent.change(esTextarea, { target: { value: '日本語' } })

    await waitFor(() => {
      expect(esView.container.querySelector('[role="status"][aria-live="polite"]')?.textContent).toBe('Cargando el diccionario')
      expect(esView.container.querySelector('section[aria-busy="true"]')?.textContent).toContain('Cargando el diccionario')
    })
    esView.unmount()

    const jaView = render(
      <I18nProvider initialLang="ja">
        <ReaderApp title="テキスト解析" />
      </I18nProvider>,
    )

    const jaTextarea = await screen.findByLabelText('解析するテキスト')
    await waitFor(() => {
      expect(jaView.container.querySelector('[role="progressbar"]') === null).toBe(true)
    })
    fireEvent.change(jaTextarea, { target: { value: '日本語' } })

    await waitFor(() => {
      expect(jaView.container.querySelector('[role="status"][aria-live="polite"]')?.textContent).toBe('辞書を読み込み中')
      expect(jaView.container.querySelector('section[aria-busy="true"]')?.textContent).toContain('辞書を読み込み中')
    })
  })

  it('unmounts the loading skeleton immediately when warm-up or analysis fails and shows the error card with Retry', async () => {
    spyOn(dictionary, 'loadCore').mockResolvedValue({
      words: 'JMdict common',
      kanji: 'KANJIDIC2',
      restCount: 0,
    })
    spyOn(dictionary, 'loadRest').mockResolvedValue(0)
    mockLanguages()

    let rejectWarmUp!: (err: Error) => void
    spyOn(tokenizer, 'warmUp').mockImplementationOnce(
      () => new Promise<undefined>((_resolve, reject) => { rejectWarmUp = reject }),
    ).mockResolvedValue(undefined)
    spyOn(tokenizer, 'tokenize').mockImplementationOnce(async () => {
      throw new Error('tokenize failed')
    })

    const { container } = render(
      <I18nProvider initialLang="en">
        <ReaderApp title="Text Analyzer" />
      </I18nProvider>,
    )

    await waitFor(() => {
      expect(container.querySelector('[role="progressbar"]') === null).toBe(true)
    })

    fireEvent.change(screen.getByLabelText('Text to read'), { target: { value: '猫' } })

    await waitFor(() => {
      expect(container.querySelector('section[aria-busy="true"]') !== null).toBe(true)
    })

    rejectWarmUp(new Error('warmUp failed'))

    await waitFor(() => {
      expect(container.querySelector('section[aria-busy="true"]') === null).toBe(true)
      expect(screen.getByText('The text analyzer could not be started. Please try again.')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
    })

    // Retrying resolves warmUp, then tokenize rejects -> skeleton unmounts and analysis error alert appears.
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))

    await waitFor(() => {
      expect(container.querySelector('section[aria-busy="true"]') === null).toBe(true)
      expect(screen.queryByText('The text analyzer could not be started. Please try again.')).toBeNull()
      expect(screen.getByText('Could not analyze this text. Please try again.')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
    })
  })

  it('does not show the analysis loading skeleton for a Spotify link', async () => {
    spyOn(dictionary, 'loadCore').mockResolvedValue({
      words: 'JMdict common',
      kanji: 'KANJIDIC2',
      restCount: 0,
    })
    spyOn(dictionary, 'loadRest').mockResolvedValue(0)
    const warmUpSpy = spyOn(tokenizer, 'warmUp').mockResolvedValue(undefined)
    mockLanguages()
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))

    const { container } = render(
      <I18nProvider initialLang="en">
        <LiveAnnouncerProvider>
          <ReaderApp title="Text Analyzer" />
        </LiveAnnouncerProvider>
      </I18nProvider>,
    )

    await waitFor(() => {
      expect(container.querySelector('[role="progressbar"]') === null).toBe(true)
    })

    fireEvent.change(screen.getByLabelText('Text to read'), {
      target: { value: 'https://open.spotify.com/track/2hoKhipu6bG2FpYDXLUk7v' },
    })

    await waitFor(() => {
      const polite = Array.from(container.querySelectorAll('[data-live-announcer] [role="status"]')).map(
        (el) => el.textContent,
      )
      expect(polite).toContain('Loading Spotify track…')
    })
    expect(container.querySelector('section[aria-busy="true"]') === null).toBe(true)
    expect(warmUpSpy).not.toHaveBeenCalled()
  })
})

describe('compact IME tuple handoff and worker recovery', () => {
  const sampleCommon: dictionary.RawWord[] = [
    [['漢字'], ['かんじ'], [[['noun'], ['kanji'], []]], 1, 'N5'],
    [['食べる'], ['たべる'], [[['ichidan verb'], ['to eat'], []]], 1, 'N5'],
    [[], ['とても'], [[['adverb'], ['very'], []]], 1, 'N5'],
  ]

  function stubCoreFetch() {
    const fetchMock = vi.fn((input: string | URL | Request) => {
      const url = String(input)
      if (url.endsWith('words-common.json')) return Promise.resolve(Response.json(sampleCommon))
      if (url.endsWith('kanji.json')) return Promise.resolve(Response.json([]))
      if (url.endsWith('meta.json')) {
        return Promise.resolve(Response.json({ words: 'test', kanji: 'test', restCount: 0 }))
      }
      return Promise.reject(new Error(`Unexpected fetch: ${url}`))
    })
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  it('sends compact tuples once per worker lifecycle without commonUrl, and resends after worker crash or timeout', async () => {
    const fetchMock = stubCoreFetch()
    vi.stubGlobal('Worker', FakeWorker as unknown as typeof Worker)

    await dictionary.loadCore()
    const commonFetchesBeforeIme = fetchMock.mock.calls.filter(([url]) => String(url).endsWith('words-common.json')).length
    expect(commonFetchesBeforeIme).toBe(1)

    // First IME call sends compact tuples.
    const prep = tokenizer.prepareConversion()
    await waitFor(() => {
      expect(FakeWorker.instances).toHaveLength(1)
      expect(FakeWorker.instances[0]!.messages).toHaveLength(1)
    })
    const firstWorker = FakeWorker.instances[0]!
    const firstMsg = firstWorker.messages[0]!
    expect(firstMsg.commonUrl).toBeUndefined()
    expect(firstMsg.lexicon).toBe(true)
    expect(firstMsg.commonWords as CommonWordTuple[]).toEqual([
      ['漢字', 'かんじ', 4000, true],
      ['食べる', 'たべる', 4000, false],
    ])
    firstWorker.onmessage?.({ data: { id: firstMsg.id, phrases: [] } } as MessageEvent)
    await prep

    // Second IME call on the same worker does NOT resend commonWords.
    const conv1 = tokenizer.convertKana('かんじ')
    await waitFor(() => {
      expect(firstWorker.messages).toHaveLength(2)
    })
    const secondMsg = firstWorker.messages[1]!
    expect(secondMsg.commonUrl).toBeUndefined()
    expect(secondMsg.commonWords).toBeUndefined()
    expect(secondMsg.convert).toBe('かんじ')
    firstWorker.onmessage?.({
      data: { id: secondMsg.id, phrases: [{ reading: 'かんじ', candidates: ['漢字', 'かんじ'] }] },
    } as MessageEvent)
    await expect(conv1).resolves.toEqual([{ reading: 'かんじ', candidates: ['漢字', 'かんじ'] }])

    // Crash the worker: next IME call spawns a fresh worker and resends compact tuples.
    const convFail = tokenizer.convertKana('たべる').then(() => undefined, (e: Error) => e)
    await waitFor(() => {
      expect(firstWorker.messages).toHaveLength(3)
    })
    firstWorker.onerror?.({ message: 'worker crashed', preventDefault() {} } as unknown as ErrorEvent)
    expect((await convFail)?.message).toBe('worker crashed')
    expect(firstWorker.terminated).toBe(true)

    const convRecovered = tokenizer.convertKana('たべる')
    await waitFor(() => {
      expect(FakeWorker.instances).toHaveLength(2)
      expect(FakeWorker.instances[1]!.messages).toHaveLength(1)
    })
    const secondWorker = FakeWorker.instances[1]!
    const recoveredMsg = secondWorker.messages[0]!
    expect(recoveredMsg.commonWords as CommonWordTuple[]).toEqual([
      ['漢字', 'かんじ', 4000, true],
      ['食べる', 'たべる', 4000, false],
    ])
    secondWorker.onmessage?.({
      data: { id: recoveredMsg.id, phrases: [{ reading: 'たべる', candidates: ['食べる', 'たべる'] }] },
    } as MessageEvent)
    await expect(convRecovered).resolves.toEqual([{ reading: 'たべる', candidates: ['食べる', 'たべる'] }])

    // Timeout the worker: next IME call spawns a third worker and resends compact tuples.
    tokenizer.setTokenizerTimeoutForTests(20)
    const timedOut = tokenizer.convertKana('かんじ').then(() => undefined, (e: Error) => e)
    expect((await timedOut)?.message).toMatch(/timed out/i)
    expect(secondWorker.terminated).toBe(true)

    tokenizer.setTokenizerTimeoutForTests(undefined)
    const afterTimeout = tokenizer.convertKana('かんじ')
    await waitFor(() => {
      expect(FakeWorker.instances).toHaveLength(3)
      expect(FakeWorker.instances[2]!.messages).toHaveLength(1)
    })
    const thirdWorker = FakeWorker.instances[2]!
    const thirdMsg = thirdWorker.messages[0]!
    expect(thirdMsg.commonWords as CommonWordTuple[]).toEqual([
      ['漢字', 'かんじ', 4000, true],
      ['食べる', 'たべる', 4000, false],
    ])
    thirdWorker.onmessage?.({
      data: { id: thirdMsg.id, phrases: [{ reading: 'かんじ', candidates: ['漢字', 'かんじ'] }] },
    } as MessageEvent)
    await expect(afterTimeout).resolves.toEqual([{ reading: 'かんじ', candidates: ['漢字', 'かんじ'] }])

    // words-common.json was never re-fetched after loadCore().
    const commonFetchesAfterIme = fetchMock.mock.calls.filter(([url]) => String(url).endsWith('words-common.json')).length
    expect(commonFetchesAfterIme).toBe(1)
  })

  it('loads the dictionary for the input method instead of latching an empty lexicon, and retries after a failed load', async () => {
    let failCore = true
    vi.stubGlobal('fetch', vi.fn((input: string | URL | Request) => {
      const url = String(input)
      if (failCore) return Promise.resolve(new Response('', { status: 503 }))
      if (url.endsWith('words-common.json')) return Promise.resolve(Response.json(sampleCommon))
      if (url.endsWith('kanji.json')) return Promise.resolve(Response.json([]))
      if (url.endsWith('meta.json')) return Promise.resolve(Response.json({ words: 'test', kanji: 'test', restCount: 0 }))
      return Promise.reject(new Error(`Unexpected fetch: ${url}`))
    }))
    vi.stubGlobal('Worker', FakeWorker as unknown as typeof Worker)

    await expect(tokenizer.prepareConversion()).rejects.toThrow()
    expect(FakeWorker.instances.flatMap((w) => w.messages)).toHaveLength(0)

    failCore = false
    const prep = tokenizer.prepareConversion()
    await waitFor(() => {
      expect(FakeWorker.instances[0]?.messages).toHaveLength(1)
    })
    const worker = FakeWorker.instances[0]!
    const msg = worker.messages[0]!
    expect(msg.commonWords as CommonWordTuple[]).toEqual([
      ['漢字', 'かんじ', 4000, true],
      ['食べる', 'たべる', 4000, false],
    ])
    worker.onmessage?.({ data: { id: msg.id, phrases: [] } } as MessageEvent)
    await prep
  })

  it('resends tuples after the worker reports a failed conversion', async () => {
    stubCoreFetch()
    vi.stubGlobal('Worker', FakeWorker as unknown as typeof Worker)
    await dictionary.loadCore()

    const prep = tokenizer.prepareConversion()
    await waitFor(() => {
      expect(FakeWorker.instances[0]?.messages).toHaveLength(1)
    })
    const worker = FakeWorker.instances[0]!
    worker.onmessage?.({ data: { id: worker.messages[0]!.id, phrases: [] } } as MessageEvent)
    await prep

    const failed = tokenizer.convertKana('かんじ').then(() => undefined, (e: Error) => e)
    await waitFor(() => {
      expect(worker.messages).toHaveLength(2)
    })
    expect(worker.messages[1]!.commonWords).toBeUndefined()
    worker.onmessage?.({ data: { id: worker.messages[1]!.id, error: 'Error: conversion failed' } } as MessageEvent)
    expect((await failed)?.message).toBe('Error: conversion failed')

    const retried = tokenizer.convertKana('かんじ')
    await waitFor(() => {
      expect(worker.messages).toHaveLength(3)
    })
    const retryMsg = worker.messages[2]!
    expect(retryMsg.commonWords as CommonWordTuple[]).toHaveLength(2)
    worker.onmessage?.({ data: { id: retryMsg.id, phrases: [] } } as MessageEvent)
    await expect(retried).resolves.toEqual([])
  })

  it('derives getImeCommonWords identically to commonWordTuples across words-common.json and excludes loadRest words', async () => {
    const rawCommon = JSON.parse(readFileSync('public/reader/data/words-common.json', 'utf8')) as dictionary.RawWord[]
    const extraRest: dictionary.RawWord[] = [
      [['稀語'], ['まれご'], [[['noun'], ['rare word'], []]], 1, 'N5'],
    ]
    vi.stubGlobal('fetch', vi.fn((input: string | URL | Request) => {
      const url = String(input)
      if (url.endsWith('words-common.json')) return Promise.resolve(Response.json(rawCommon))
      if (url.endsWith('words-rest.json')) return Promise.resolve(Response.json(extraRest))
      if (url.endsWith('kanji.json')) return Promise.resolve(Response.json([]))
      if (url.endsWith('meta.json')) return Promise.resolve(Response.json({ words: 'test', kanji: 'test', restCount: 1 }))
      return Promise.reject(new Error(`Unexpected fetch: ${url}`))
    }))

    await dictionary.loadCore()
    await dictionary.loadRest()

    const derived = await dictionary.getImeCommonWords()
    const expected = commonWordTuples(rawCommon)
    expect(derived).toEqual(expected)
    expect(derived.some(([surface]) => surface === '稀語')).toBe(false)
  })
})
