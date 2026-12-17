import { ErrorBoundary } from '@/components/error-boundary'
import { ErrorStateCard } from '@/components/error-state-card'
import { I18nProvider } from '@/lib/i18n'
import { isBoolean, readJson } from '@/lib/safe-storage'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import * as dictionary from '../lib/dictionary'
import * as languages from '../lib/languages'
import {
  clearInvalidReaderStorage,
  DEFAULT_DISPLAY_OPTIONS,
  DEFAULT_HISTORY,
  DEFAULT_IME,
  DEFAULT_IME_PICKS,
  DEFAULT_KANJI_OPEN,
  DEFAULT_LANGUAGE_CHOICE,
  isDisplayOptions,
  isImePicks,
  isLanguageChoice,
  isReaderHistory,
  READER_STORAGE_KEYS,
  readImePicks,
  readReaderHistory,
} from '../lib/storage'
import * as tokenizer from '../lib/tokenizer'
import {
  buildReaderUrl,
  createDebouncedUrlSync,
  MAX_URL_QUERY_BYTES,
  parseMode,
  VALID_MODES,
} from '../lib/url-sync'
import ReaderApp from '../reader-app'

function setUrl(url: string) {
  const win = window as unknown as { happyDOM?: { setURL: (next: string) => void } }
  win.happyDOM?.setURL(url)
}

let restoreReaderMocks: (() => void) | undefined

beforeEach(() => {
  localStorage.clear()
  setUrl('http://localhost/analyzer')
})

afterEach(() => {
  cleanup()
  restoreReaderMocks?.()
  restoreReaderMocks = undefined
  localStorage.clear()
})

function mockReaderDependencies() {
  const core = spyOn(dictionary, 'loadCore').mockResolvedValue({ words: 'test', kanji: 'test' } as never)
  const rest = spyOn(dictionary, 'loadRest').mockResolvedValue(0 as never)
  const warm = spyOn(tokenizer, 'warmUp').mockResolvedValue(undefined)
  const langs = spyOn(languages, 'detectLanguages').mockResolvedValue({
    languages: [],
    translationConfigured: false,
    detected: 'en',
  })
  restoreReaderMocks = () => {
    core.mockRestore()
    rest.mockRestore()
    warm.mockRestore()
    langs.mockRestore()
  }
}

describe('reader storage validation', () => {
  const corruptPayloads = ['null', '{}', '[]', '[1, 2, 3]', '{"bad":1}', '{invalid-json', '"text"', '42']

  it('rejects "null", "{}", arrays, and malformed JSON for every reader-* key without throwing', () => {
    for (const raw of corruptPayloads) {
      localStorage.setItem(READER_STORAGE_KEYS.display, raw)
      expect(readJson(READER_STORAGE_KEYS.display, DEFAULT_DISPLAY_OPTIONS, isDisplayOptions)).toEqual(
        DEFAULT_DISPLAY_OPTIONS,
      )

      localStorage.setItem(READER_STORAGE_KEYS.translateTo, raw)
      expect(readJson(READER_STORAGE_KEYS.translateTo, DEFAULT_LANGUAGE_CHOICE, isLanguageChoice)).toEqual(
        DEFAULT_LANGUAGE_CHOICE,
      )

      localStorage.setItem(READER_STORAGE_KEYS.kanjiOpen, raw)
      expect(readJson(READER_STORAGE_KEYS.kanjiOpen, DEFAULT_KANJI_OPEN, isBoolean)).toBe(DEFAULT_KANJI_OPEN)

      localStorage.setItem(READER_STORAGE_KEYS.ime, raw)
      expect(readJson(READER_STORAGE_KEYS.ime, DEFAULT_IME, isBoolean)).toBe(DEFAULT_IME)
    }

    // reader-history expects string[] (so "[]" is valid, while "null", "{}", "[1, 2, 3]", malformed JSON are rejected)
    for (const raw of ['null', '{}', '[1, 2, 3]', '{"a":"b"}', '{invalid-json', '"text"', '42']) {
      localStorage.setItem(READER_STORAGE_KEYS.history, raw)
      expect(readJson(READER_STORAGE_KEYS.history, DEFAULT_HISTORY, isReaderHistory)).toEqual(DEFAULT_HISTORY)
    }

    // reader-ime-picks expects plain object with string values (so "{}" is valid, while "null", arrays, non-string values, malformed JSON are rejected)
    for (const raw of ['null', '[]', '["a"]', '{"k":123}', '{"k":null}', '{invalid-json', '"text"', '42']) {
      localStorage.setItem(READER_STORAGE_KEYS.imePicks, raw)
      expect(readJson(READER_STORAGE_KEYS.imePicks, DEFAULT_IME_PICKS, isImePicks)).toEqual(DEFAULT_IME_PICKS)
    }
  })

  it('preserves valid reader-* values while removing corrupted ones in clearInvalidReaderStorage', () => {
    localStorage.setItem(READER_STORAGE_KEYS.history, JSON.stringify(['日本語', '猫']))
    localStorage.setItem(READER_STORAGE_KEYS.display, 'null')
    localStorage.setItem(READER_STORAGE_KEYS.translateTo, '{}')
    localStorage.setItem(READER_STORAGE_KEYS.kanjiOpen, '{bad')
    localStorage.setItem(READER_STORAGE_KEYS.ime, JSON.stringify(true))
    localStorage.setItem(READER_STORAGE_KEYS.imePicks, 'null')

    clearInvalidReaderStorage()

    expect(localStorage.getItem(READER_STORAGE_KEYS.history)).toBe(JSON.stringify(['日本語', '猫']))
    expect(localStorage.getItem(READER_STORAGE_KEYS.ime)).toBe('true')
    expect(localStorage.getItem(READER_STORAGE_KEYS.display)).toBeNull()
    expect(localStorage.getItem(READER_STORAGE_KEYS.translateTo)).toBeNull()
    expect(localStorage.getItem(READER_STORAGE_KEYS.kanjiOpen)).toBeNull()
    expect(localStorage.getItem(READER_STORAGE_KEYS.imePicks)).toBeNull()
  })
})

describe('list-like reader keys', () => {
  it('drops only invalid reader-history entries and keeps the rest', () => {
    localStorage.setItem(READER_STORAGE_KEYS.history, JSON.stringify(['日本語', 1, null, '猫', { a: 1 }]))

    expect(readReaderHistory()).toEqual(['日本語', '猫'])
    expect(JSON.parse(localStorage.getItem(READER_STORAGE_KEYS.history) ?? 'null')).toEqual(['日本語', '猫'])
  })

  it('drops only invalid reader-ime-picks entries and keeps the rest', () => {
    localStorage.setItem(READER_STORAGE_KEYS.imePicks, JSON.stringify({ かみ: '紙', はし: 3, くも: null, あめ: '雨' }))

    expect(readImePicks()).toEqual({ かみ: '紙', あめ: '雨' })
    expect(JSON.parse(localStorage.getItem(READER_STORAGE_KEYS.imePicks) ?? 'null')).toEqual({ かみ: '紙', あめ: '雨' })
  })

  it('still removes list keys whose container type is wrong', () => {
    localStorage.setItem(READER_STORAGE_KEYS.history, '{"a":"b"}')
    localStorage.setItem(READER_STORAGE_KEYS.imePicks, '["a"]')

    expect(readReaderHistory()).toEqual(DEFAULT_HISTORY)
    expect(readImePicks()).toEqual(DEFAULT_IME_PICKS)
    expect(localStorage.getItem(READER_STORAGE_KEYS.history)).toBeNull()
    expect(localStorage.getItem(READER_STORAGE_KEYS.imePicks)).toBeNull()
  })

  it('keeps valid entries of partially corrupted lists in clearInvalidReaderStorage', () => {
    localStorage.setItem(READER_STORAGE_KEYS.history, JSON.stringify(['図書館', 42]))
    localStorage.setItem(READER_STORAGE_KEYS.imePicks, JSON.stringify({ ほん: '本', bad: false }))

    clearInvalidReaderStorage()

    expect(JSON.parse(localStorage.getItem(READER_STORAGE_KEYS.history) ?? 'null')).toEqual(['図書館'])
    expect(JSON.parse(localStorage.getItem(READER_STORAGE_KEYS.imePicks) ?? 'null')).toEqual({ ほん: '本' })
  })
})

describe('parseMode', () => {
  it('resolves invalid ?m= values to auto while preserving valid modes', () => {
    expect(parseMode('invalid-mode')).toBe('auto')
    expect(parseMode('')).toBe('auto')
    expect(parseMode(null)).toBe('auto')
    expect(parseMode(undefined)).toBe('auto')
    expect(parseMode('JAPANESE')).toBe('auto')

    for (const mode of VALID_MODES) {
      expect(parseMode(mode)).toBe(mode)
    }
  })
})

describe('buildReaderUrl and createDebouncedUrlSync', () => {
  it('keeps valid short ?q= and ?m= shareable links intact', () => {
    expect(buildReaderUrl('/analyzer', '猫', 'auto')).toBe('/analyzer?q=%E7%8C%AB')
    expect(buildReaderUrl('/analyzer', 'watashi', 'romaji')).toBe('/analyzer?q=watashi&m=romaji')
    expect(buildReaderUrl('/analyzer', '', 'english')).toBe('/analyzer?m=english')
    expect(buildReaderUrl('/analyzer', '', 'auto')).toBe('/analyzer')
  })

  it('carries the study-bridge kanji and source page, keeping them when ?q= is dropped', () => {
    expect(buildReaderUrl('/analyzer', '月', 'auto', MAX_URL_QUERY_BYTES, { kanji: '月', from: 'kanji' })).toBe(
      '/analyzer?q=%E6%9C%88&kanji=%E6%9C%88&from=kanji',
    )
    expect(buildReaderUrl('/analyzer', '花'.repeat(2000), 'auto', MAX_URL_QUERY_BYTES, { from: 'words' })).toBe('/analyzer?from=words')
  })

  it('keeps ?q= for a long Japanese passage that fits the byte cap', () => {
    const passage = '花'.repeat(600) // 600 Japanese chars -> 5,402 encoded bytes
    const url = buildReaderUrl('/analyzer', passage, 'japanese')
    const params = new URLSearchParams(url.split('?')[1] ?? '')
    expect(params.get('q')).toBe(passage)
    expect(params.get('m')).toBe('japanese')
  })

  it('omits ?q= when encoded query bytes exceed the cap while keeping ?m=', () => {
    const longLyrics = '花'.repeat(2000) // 2,000 Japanese chars -> ~18,002 encoded bytes
    const urlAuto = buildReaderUrl('/analyzer', longLyrics, 'auto')
    expect(urlAuto).toBe('/analyzer')

    const urlJapanese = buildReaderUrl('/analyzer', longLyrics, 'japanese')
    expect(urlJapanese).toBe('/analyzer?m=japanese')
    const qs = urlJapanese.split('?')[1] ?? ''
    expect(new TextEncoder().encode(qs).byteLength).toBeLessThanOrEqual(MAX_URL_QUERY_BYTES)
  })

  it('debounces rapid updates and skips unchanged URLs', async () => {
    const calls: string[] = []
    let currentSearch = ''
    const manager = createDebouncedUrlSync({
      delayMs: 25,
      getLocation: () => ({ pathname: '/analyzer', search: currentSearch }),
      replaceState: (url) => {
        calls.push(url)
        const idx = url.indexOf('?')
        currentSearch = idx >= 0 ? url.slice(idx) : ''
      },
    })

    // Simulate 160 rapid keystrokes
    let text = ''
    for (let i = 0; i < 160; i++) {
      text += 'a'
      manager.schedule(text, 'auto')
    }
    expect(calls).toHaveLength(0)

    await new Promise((resolve) => setTimeout(resolve, 60))
    expect(calls).toHaveLength(1)
    expect(calls[0]).toBe(`/analyzer?q=${text}`)

    // Scheduling the exact same state again should skip replaceState
    manager.schedule(text, 'auto')
    await new Promise((resolve) => setTimeout(resolve, 60))
    expect(calls).toHaveLength(1)

    manager.cancel()
  })

  it('ignores SecurityError thrown by window.history.replaceState', () => {
    const replaceState = () => {
      throw new DOMException('Attempt to use history.replaceState() more than 100 times per 30 seconds', 'SecurityError')
    }
    const manager = createDebouncedUrlSync({
      delayMs: 10,
      getLocation: () => ({ pathname: '/analyzer', search: '' }),
      replaceState,
    })

    manager.schedule('hello', 'auto')
    expect(() => manager.flush()).not.toThrow()
  })
})

describe('ReaderApp resilience and ErrorBoundary retry recovery', () => {
  it('mounts cleanly with corrupted reader-* values and ?m=invalid-mode', () => {
    mockReaderDependencies()
    setUrl('http://localhost/analyzer?q=%E7%8C%AB&m=invalid-mode')
    localStorage.setItem(READER_STORAGE_KEYS.display, 'null')
    localStorage.setItem(READER_STORAGE_KEYS.history, '{}')
    localStorage.setItem(READER_STORAGE_KEYS.translateTo, 'null')
    localStorage.setItem(READER_STORAGE_KEYS.kanjiOpen, '{bad')
    localStorage.setItem(READER_STORAGE_KEYS.ime, '[]')
    localStorage.setItem(READER_STORAGE_KEYS.imePicks, 'null')

    render(
      <I18nProvider initialLang="en">
        <ReaderApp title="Text Analyzer" />
      </I18nProvider>,
    )

    expect(screen.getByLabelText('Text to read')).toHaveValue('猫')
    const radios = screen.getAllByRole('radio')
    expect(radios[0]).toHaveAttribute('aria-checked', 'true')
  })

  it('clears corrupted reader-* storage on ErrorBoundary retry and recovers', async () => {
    mockReaderDependencies()
    const errorSpy = spyOn(console, 'error').mockImplementation(() => {})
    localStorage.setItem(READER_STORAGE_KEYS.display, 'null')
    localStorage.setItem(READER_STORAGE_KEYS.history, JSON.stringify(['図書館']))

    function FlakyReader() {
      if (localStorage.getItem(READER_STORAGE_KEYS.display) === 'null') {
        throw new TypeError("Cannot read properties of null (reading 'furigana')")
      }
      return <ReaderApp title="Text Analyzer" />
    }

    try {
      render(
        <I18nProvider initialLang="en">
          <ErrorBoundary
            onReset={clearInvalidReaderStorage}
            fallback={({ reset }) => (
              <ErrorStateCard
                isError
                showHeader={false}
                kickerJa="エラー"
                kicker="Error"
                title="Something went wrong"
                description="Try again"
                retryLabel="Try again"
                onRetry={reset}
                homeLabel="Home"
                homeHref="/"
              />
            )}
          >
            <FlakyReader />
          </ErrorBoundary>
        </I18nProvider>,
      )

      const retryButton = screen.getByRole('button', { name: 'Try again' })
      fireEvent.click(retryButton)

      await waitFor(() => {
        expect(screen.getByLabelText('Text to read')).toBeInTheDocument()
      })
      // Valid history was preserved while corrupted display was cleared and re-initialized cleanly.
      expect(JSON.parse(localStorage.getItem(READER_STORAGE_KEYS.history) ?? '[]')).toEqual(['図書館'])
      expect(JSON.parse(localStorage.getItem(READER_STORAGE_KEYS.display) ?? 'null')).toEqual(DEFAULT_DISPLAY_OPTIONS)
    } finally {
      errorSpy.mockRestore()
    }
  })
})
