import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { IpadicFeatures } from 'kuromoji'
import type { ReactNode } from 'react'
import { LiveAnnouncerProvider } from '@/components/ui/live-region'
import { I18nProvider } from '@/lib/i18n'
import * as dictionary from '../lib/dictionary'
import * as languages from '../lib/languages'
import * as spotify from '../lib/spotify'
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

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function makeToken(surface: string, pos: string, reading: string, basic = surface): IpadicFeatures {
  return {
    word_id: 1,
    word_type: 'KNOWN',
    word_position: 1,
    surface_form: surface,
    pos,
    pos_detail_1: '一般',
    pos_detail_2: '*',
    pos_detail_3: '*',
    conjugated_type: '*',
    conjugated_form: '*',
    basic_form: basic,
    reading,
    pronunciation: reading,
  }
}

describe('ReaderApp lazy-loading cancellation and stale-request guards', () => {
  beforeEach(() => {
    const win = window as unknown as { happyDOM?: { setURL: (url: string) => void } }
    win.happyDOM?.setURL('http://localhost:3000/analyzer')
    localStorage.clear()
    dictionary.resetDictionary()
    tokenizer.resetTokenizerForTests()
    spotify.resetSpotifyCacheForTests()
    vi.spyOn(window.history, 'replaceState').mockImplementation(() => {})
    vi.spyOn(dictionary, 'loadCore').mockResolvedValue({ words: 'test', kanji: 'test', restCount: 0 })
    vi.spyOn(dictionary, 'loadRest').mockResolvedValue(0)
    vi.spyOn(tokenizer, 'warmUp').mockResolvedValue(undefined)
  })

  afterEach(() => {
    cleanup()
    localStorage.clear()
    dictionary.resetDictionary()
    tokenizer.resetTokenizerForTests()
    spotify.resetSpotifyCacheForTests()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('does not commit stale analysis results when input is superseded while in flight', async () => {
    vi.spyOn(languages, 'detectLanguages').mockResolvedValue({
      languages: [],
      detected: 'EN-US',
      translationConfigured: false,
    })

    const firstTokens = deferred<IpadicFeatures[]>()
    const secondTokens = deferred<IpadicFeatures[]>()
    let call = 0
    vi.spyOn(tokenizer, 'tokenize').mockImplementation(() => {
      call += 1
      return call === 1 ? firstTokens.promise : secondTokens.promise
    })

    render(<ReaderApp title="Text Analyzer" />, { wrapper: Wrapper })
    const textarea = screen.getByLabelText('Text to read')

    // Start first analysis (includes Chinese glyph 步 -> 歩 to also exercise glyph-normalize dynamic import)
    fireEvent.change(textarea, { target: { value: '步く' } })
    await waitFor(() => expect(call).toBe(1))

    // Supersede with a second input while the first analysis is still pending
    fireEvent.change(textarea, { target: { value: '猫' } })
    await waitFor(() => expect(call).toBe(2))

    // Resolve the second (newer) analysis first, then resolve the stale first analysis
    await act(async () => {
      secondTokens.resolve([makeToken('猫', '名詞', 'ネコ')])
    })
    await screen.findAllByText('neko')

    await act(async () => {
      firstTokens.resolve([makeToken('歩く', '動詞', 'アルク')])
    })

    // The newer result must remain intact and stale reading must not overwrite it
    expect(screen.getAllByText('neko').length).toBeGreaterThan(0)
    expect(screen.queryByText('aruku')).toBeNull()
  })

  it('does not commit stale Spotify metadata when the pasted link is cleared while in flight', async () => {
    vi.spyOn(languages, 'detectLanguages').mockResolvedValue({
      languages: [],
      detected: 'EN-US',
      translationConfigured: false,
    })

    const pendingInfo = deferred<spotify.SpotifyInfo>()
    let capturedSignal: AbortSignal | undefined
    vi.spyOn(spotify, 'fetchSpotifyInfo').mockImplementation((_link, signal) => {
      capturedSignal = signal
      return pendingInfo.promise
    })

    render(<ReaderApp title="Text Analyzer" />, { wrapper: Wrapper })
    const textarea = screen.getByLabelText('Text to read') as HTMLTextAreaElement

    fireEvent.change(textarea, { target: { value: 'https://open.spotify.com/track/2hoKhipu6bG2FpYDXLUk7v' } })
    await waitFor(() => expect(capturedSignal).toBeDefined())

    // Clear input while Spotify info request is still pending
    fireEvent.change(textarea, { target: { value: '' } })
    expect(capturedSignal?.aborted).toBe(true)

    await act(async () => {
      pendingInfo.resolve({ title: '花鬘', artist: '植田真梨恵' })
    })

    expect(textarea.value).toBe('')
    expect(screen.queryByText('花鬘 · 植田真梨恵')).toBeNull()
  })

  it('does not commit stale translation when the input changes while translation is in flight', async () => {
    vi.spyOn(languages, 'detectLanguages').mockResolvedValue({
      languages: [{ code: 'EN-US', name: 'English' }],
      detected: 'EN-US',
      translationConfigured: true,
    })
    vi.spyOn(tokenizer, 'tokenize').mockImplementation(async (source: string) =>
      source === '猫' ? [makeToken('猫', '名詞', 'ネコ')] : [makeToken('犬', '名詞', 'イヌ')],
    )

    const firstTranslation = deferred<translateLib.Translated>()
    let capturedSignal: AbortSignal | undefined
    vi.spyOn(translateLib, 'translate').mockImplementation((_text, _to, signal) => {
      capturedSignal = signal
      return firstTranslation.promise
    })

    render(<ReaderApp title="Text Analyzer" />, { wrapper: Wrapper })
    const textarea = screen.getByLabelText('Text to read')

    fireEvent.change(textarea, { target: { value: '猫' } })
    await screen.findAllByText('neko')
    await waitFor(() => expect(capturedSignal).toBeDefined(), { timeout: 2500 })

    // Clear the input while translation is pending -> aborts translation
    fireEvent.change(textarea, { target: { value: '' } })
    expect(capturedSignal?.aborted).toBe(true)

    await act(async () => {
      firstTranslation.resolve({ text: 'Cat', provider: 'DeepL' })
    })

    expect(screen.queryByText('Cat')).toBeNull()
  })
})
