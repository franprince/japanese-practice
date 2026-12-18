import { LiveAnnouncerProvider } from '@/components/ui/live-region'
import { I18nProvider, useI18n } from '@/lib/i18n'
import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { act, cleanup, render as renderView, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useRef, useState } from 'react'
import { JapaneseTextarea } from '../components/JapaneseTextarea'
import { LyricsView } from '../components/LyricsView'
import { Transcriptions, TranslationContent } from '../components/SentenceView'
import { CopyButton, SpeakButton } from '../components/ui'
import * as dictionary from '../lib/dictionary'
import { FALLBACK_LANGUAGES } from '../lib/languages'
import { resetTokenizerForTests, setTokenizerTimeoutForTests, tokenize, warmUp } from '../lib/tokenizer'
import { vi } from './vi'

const render = (view: ReactElement) => renderView(<I18nProvider initialLang="en">{view}</I18nProvider>)
const renderWithAnnouncer = (view: ReactElement) =>
  renderView(
    <I18nProvider initialLang="en">
      <LiveAnnouncerProvider>{view}</LiveAnnouncerProvider>
    </I18nProvider>,
  )

function politeSlots() {
  return Array.from(document.querySelectorAll('[data-live-announcer] [role="status"]')).map(
    (slot) => slot.textContent,
  )
}

function visibleText(text: string) {
  return screen.getAllByText(text).find((el) => !el.closest('[data-live-announcer]'))
}

beforeEach(() => {
  resetTokenizerForTests()
  const win = window as unknown as { happyDOM?: { setURL: (url: string) => void } }
  win.happyDOM?.setURL('http://localhost/analyzer')
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  setTokenizerTimeoutForTests(undefined)
  resetTokenizerForTests()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

class FakeWorker {
  static instances: FakeWorker[] = []
  onmessage: ((e: MessageEvent) => void) | null = null
  onerror: ((e: ErrorEvent) => void) | null = null
  onmessageerror: ((e: MessageEvent) => void) | null = null
  terminated = false
  messages: unknown[] = []

  constructor() {
    FakeWorker.instances.push(this)
  }

  postMessage(data: unknown) {
    this.messages.push(data)
  }

  terminate() {
    this.terminated = true
  }
}

describe('tokenizer worker recovery', () => {
  it('rejects pending promises on worker.onerror, terminates the broken worker, and spawns a fresh one on retry', async () => {
    FakeWorker.instances = []
    vi.stubGlobal('Worker', FakeWorker as unknown as typeof Worker)

    const err1 = warmUp().then(() => undefined, (e: Error) => e)
    const err2 = tokenize('猫').then(() => undefined, (e: Error) => e)
    expect(FakeWorker.instances).toHaveLength(1)
    const first = FakeWorker.instances[0]!

    first.onerror?.({ message: 'worker crashed', preventDefault() {} } as unknown as ErrorEvent)

    expect((await err1)?.message).toBe('worker crashed')
    expect((await err2)?.message).toBe('worker crashed')
    expect(first.terminated).toBe(true)

    const p3 = tokenize('犬')
    expect(FakeWorker.instances).toHaveLength(2)
    const second = FakeWorker.instances[1]!
    const sent = second.messages[0] as { id: number }
    second.onmessage?.({ data: { id: sent.id, tokens: [{ surface_form: '犬' }] } } as MessageEvent)

    await expect(p3).resolves.toEqual([{ surface_form: '犬' } as never])
  })

  it('recovers from worker.onmessageerror and request timeouts', async () => {
    FakeWorker.instances = []
    vi.stubGlobal('Worker', FakeWorker as unknown as typeof Worker)

    const err1 = tokenize('猫').then(() => undefined, (e: Error) => e)
    const first = FakeWorker.instances[0]!
    first.onmessageerror?.({} as MessageEvent)
    expect((await err1)?.message).toMatch(/unreadable response/i)
    expect(first.terminated).toBe(true)

    setTokenizerTimeoutForTests(25)
    const err2 = tokenize('鳥').then(() => undefined, (e: Error) => e)
    const second = FakeWorker.instances[1]!
    expect((await err2)?.message).toMatch(/timed out/i)
    expect(second.terminated).toBe(true)
  })
})

describe('dictionary getStrokes recovery', () => {
  it('clears the cached strokes promise on rejection so the next call succeeds', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response('oops', { status: 500 }))
      .mockResolvedValueOnce(Response.json({ 本: ['M10 10 L90 90'] }))
    vi.stubGlobal('fetch', fetchMock)

    const dict = await import(`../lib/dictionary.ts?strokes=${Date.now()}`)
    await expect(dict.getStrokes('本')).rejects.toThrow(/strokes\/\d+\.json/)
    await expect(dict.getStrokes('本')).resolves.toEqual(['M10 10 L90 90'])
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})

describe('translation unavailable and retryable error views', () => {
  const language = {
    languages: FALLBACK_LANGUAGES,
    detected: 'EN-US',
    choice: { mode: 'en' as const },
    onChoice: () => {},
    target: 'EN-US',
  }

  it('renders a calm neutral unavailability bar with Google Translate and DeepL links in SentenceView', () => {
    render(
      <Transcriptions
        text="私は本を読む。"
        hiragana="わたしはほんをよむ。"
        romaji="watashi wa hon o yomu."
        translation={{ status: 'unavailable' }}
        language={language}
      />,
    )

    expect(screen.getByText('Automatic translation is unavailable here.')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
    const google = screen.getByRole('link', { name: 'Open in Google Translate' })
    const deepl = screen.getByRole('link', { name: 'Open in DeepL' })
    expect(google).toHaveAttribute('href', expect.stringContaining('translate.google.com'))
    expect(deepl).toHaveAttribute('href', expect.stringContaining('deepl.com/translator'))
  })

  it('announces retryable translation errors via LiveAnnouncerProvider and keeps the Retry button outside role=alert', async () => {
    const user = userEvent.setup()
    const onRetry = vi.fn()
    const { container } = renderWithAnnouncer(
      <TranslationContent
        translation={{ status: 'error', code: 'timeout', retryable: true }}
        onRetry={onRetry}
      />,
    )

    const errorText = screen.getByText('Translation timed out. Please try again.', { selector: '.text-destructive > span' })
    const banner = errorText.parentElement!
    expect(banner).toHaveClass('text-destructive', 'border-destructive/25', 'bg-destructive/5')
    expect(banner.closest('[role="alert"]')).toBeNull()

    const retryButton = screen.getByRole('button', { name: 'Retry' })
    expect(retryButton).toHaveClass('border-destructive')
    expect(retryButton.closest('[role="alert"]')).toBeNull()
    expect(retryButton.closest('[role="status"]')).toBeNull()

    const assertiveSlots = Array.from(container.querySelectorAll('[data-live-announcer] [role="alert"]'))
    expect(assertiveSlots.map((el) => el.textContent)).toContain('Translation timed out. Please try again.')
    await user.click(retryButton)
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('announces translation loading politely without inline live regions and re-announces on retry', () => {
    const { container, rerender } = renderWithAnnouncer(
      <TranslationContent translation={{ status: 'loading' }} />,
    )

    expect(
      Array.from(container.querySelectorAll('[aria-live]')).filter((el) => !el.closest('[data-live-announcer]')),
    ).toHaveLength(0)
    expect(
      Array.from(container.querySelectorAll('[role="status"]')).filter((el) => !el.closest('[data-live-announcer]')),
    ).toHaveLength(0)

    const politeText = () =>
      Array.from(container.querySelectorAll('[data-live-announcer] [role="status"]')).map((el) => el.textContent)
    const assertiveText = () =>
      Array.from(container.querySelectorAll('[data-live-announcer] [role="alert"]')).map((el) => el.textContent)

    expect(politeText()).toEqual(['Translating', ''])

    // Re-rendering in the same loading state does not duplicate the announcement.
    rerender(
      <I18nProvider initialLang="en">
        <LiveAnnouncerProvider>
          <TranslationContent translation={{ status: 'loading' }} />
        </LiveAnnouncerProvider>
      </I18nProvider>,
    )
    expect(politeText()).toEqual(['Translating', ''])

    // Transition to error announces assertively, then retrying back to loading re-announces politely.
    rerender(
      <I18nProvider initialLang="en">
        <LiveAnnouncerProvider>
          <TranslationContent translation={{ status: 'error', code: 'timeout', retryable: true }} onRetry={() => {}} />
        </LiveAnnouncerProvider>
      </I18nProvider>,
    )
    expect(assertiveText()).toEqual(['Translation timed out. Please try again.', ''])

    rerender(
      <I18nProvider initialLang="en">
        <LiveAnnouncerProvider>
          <TranslationContent translation={{ status: 'loading' }} />
        </LiveAnnouncerProvider>
      </I18nProvider>,
    )
    expect(politeText()).toEqual(['', 'Translating'])
  })

  it('updates visible translation error copy immediately when switching UI language', async () => {
    function SwitchableTranslationError() {
      const { setLang } = useI18n()
      return (
        <div>
          <button type="button" onClick={() => setLang('es')}>ES</button>
          <button type="button" onClick={() => setLang('ja')}>JA</button>
          <TranslationContent
            translation={{ status: 'error', code: 'rate_limited', retryable: true }}
            onRetry={() => {}}
          />
        </div>
      )
    }

    const user = userEvent.setup()
    renderWithAnnouncer(<SwitchableTranslationError />)

    expect(
      screen.getByText('Too many translation requests right now. Please try again in a moment.', {
        selector: '.text-destructive > span',
      }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'ES' }))
    await waitFor(() => {
      expect(
        screen.getByText('Hay demasiadas solicitudes de traducción en este momento. Intenta de nuevo en unos instantes.', {
          selector: '.text-destructive > span',
        }),
      ).toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: 'JA' }))
    await waitFor(() => {
      expect(
        screen.getByText('翻訳リクエストが集中しています。しばらくしてからもう一度お試しください。', {
          selector: '.text-destructive > span',
        }),
      ).toBeInTheDocument()
    })
  })

  it('renders the neutral unavailability bar in LyricsView', () => {
    render(
      <LyricsView
        text={'猫を見た\n犬も見た'}
        lines={[
          { text: '猫を見た', segments: [] },
          { text: '犬も見た', segments: [] },
        ]}
        translation={{ status: 'unavailable' }}
        options={{ furigana: true, romaji: true }}
        onOptions={() => {}}
        language={language}
        onSelect={() => {}}
        onKanji={() => {}}
      />,
    )

    expect(screen.getByText('Automatic translation is unavailable here.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open in Google Translate' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open in DeepL' })).toBeInTheDocument()
  })
})

describe('CopyButton and SpeakButton feedback', () => {
  it('catches clipboard rejection in CopyButton and shows inline feedback', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn(() => Promise.reject(new Error('Permission denied')))
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })

    renderWithAnnouncer(<CopyButton text="日本語" label="Copy text" />)
    await user.click(screen.getByRole('button', { name: 'Copy text' }))

    await waitFor(() => {
      const feedback = visibleText('Copy blocked')
      expect(feedback).toBeDefined()
      expect(feedback).toHaveClass('text-destructive')
      expect(feedback).not.toHaveAttribute('role')
      expect(feedback).not.toHaveAttribute('aria-live')
      expect(politeSlots()).toContain('Copy blocked')
    })
  })

  it('shows speaking state and error feedback in SpeakButton', async () => {
    const user = userEvent.setup()
    let lastUtterance: {
      onstart?: () => void
      onend?: () => void
      onerror?: (e: { error: string }) => void
    } | undefined

    class FakeUtterance {
      lang = ''
      rate = 1
      voice: unknown
      onstart?: () => void
      onend?: () => void
      onerror?: (e: { error: string }) => void
      constructor(public text: string) {}
    }

    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
    vi.stubGlobal('speechSynthesis', {
      cancel: vi.fn(),
      getVoices: vi.fn(() => []),
      speak: vi.fn((u: FakeUtterance) => {
        lastUtterance = u
      }),
      addEventListener: vi.fn(),
    })

    renderWithAnnouncer(<SpeakButton text="こんにちは" label="Listen" />)
    await user.click(screen.getByRole('button', { name: 'Listen' }))
    expect(lastUtterance).toBeDefined()

    act(() => {
      lastUtterance!.onstart?.()
    })
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Listen' })).toHaveAttribute('aria-pressed', 'true')
    })

    act(() => {
      lastUtterance!.onerror?.({ error: 'synthesis-failed' })
    })
    await waitFor(() => {
      const feedback = visibleText('Could not play audio.')
      expect(feedback).toBeDefined()
      expect(feedback).toHaveClass('text-destructive')
      expect(feedback).not.toHaveAttribute('role')
      expect(feedback).not.toHaveAttribute('aria-live')
      expect(politeSlots()).toContain('Could not play audio.')
    })
  })

  it('stops speech and resets aria-pressed when clicking SpeakButton while speaking', async () => {
    const user = userEvent.setup()
    let lastUtterance: {
      onstart?: () => void
      onend?: () => void
      onerror?: (e: { error: string }) => void
    } | undefined

    class FakeUtterance {
      lang = ''
      rate = 1
      voice: unknown
      onstart?: () => void
      onend?: () => void
      onerror?: (e: { error: string }) => void
      constructor(public text: string) {}
    }

    const cancel = vi.fn()
    const speak = vi.fn((u: FakeUtterance) => {
      lastUtterance = u
    })

    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
    vi.stubGlobal('speechSynthesis', {
      cancel,
      getVoices: vi.fn(() => []),
      speak,
      addEventListener: vi.fn(),
    })

    render(<SpeakButton text="こんにちは" label="Listen" />)
    await user.click(screen.getByRole('button', { name: 'Listen' }))
    expect(speak).toHaveBeenCalledTimes(1)
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(lastUtterance).toBeDefined()

    act(() => {
      lastUtterance!.onstart?.()
    })
    const activeButton = await waitFor(() => {
      const btn = screen.getByRole('button', { name: 'Listen' })
      expect(btn).toHaveAttribute('aria-pressed', 'true')
      return btn
    })

    await user.click(activeButton)

    expect(cancel).toHaveBeenCalledTimes(2)
    expect(speak).toHaveBeenCalledTimes(1)
    const stoppedButton = screen.getByRole('button', { name: 'Listen' })
    expect(stoppedButton).toHaveAttribute('aria-pressed', 'false')
  })

  it('stops speech when a speaking SpeakButton unmounts', async () => {
    const user = userEvent.setup()
    let lastUtterance: { onstart?: () => void } | undefined

    class FakeUtterance {
      lang = ''
      rate = 1
      voice: unknown
      onstart?: () => void
      onend?: () => void
      onerror?: (e: { error: string }) => void
      constructor(public text: string) {}
    }

    const cancel = vi.fn()
    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
    vi.stubGlobal('speechSynthesis', {
      cancel,
      getVoices: vi.fn(() => []),
      speak: vi.fn((u: FakeUtterance) => {
        lastUtterance = u
      }),
      addEventListener: vi.fn(),
    })

    const { unmount } = render(<SpeakButton text="こんにちは" label="Listen" />)
    await user.click(screen.getByRole('button', { name: 'Listen' }))
    act(() => {
      lastUtterance!.onstart?.()
    })
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Listen' })).toHaveAttribute('aria-pressed', 'true')
    })
    const cancelsBeforeUnmount = cancel.mock.calls.length

    unmount()

    expect(cancel).toHaveBeenCalledTimes(cancelsBeforeUnmount + 1)
  })

  it('localizes SpeakButton errors and updates them when UI language changes', async () => {
    const user = userEvent.setup()
    let lastUtterance: { onerror?: (e: { error: string }) => void } | undefined

    class FakeUtterance {
      lang = ''
      rate = 1
      voice: unknown
      onerror?: (e: { error: string }) => void
      constructor(public text: string) {}
    }

    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
    vi.stubGlobal('speechSynthesis', {
      cancel: vi.fn(),
      getVoices: vi.fn(() => []),
      speak: vi.fn((u: FakeUtterance) => {
        lastUtterance = u
      }),
      addEventListener: vi.fn(),
    })

    function SwitchableSpeak() {
      const { setLang } = useI18n()
      return (
        <div>
          <button type="button" onClick={() => setLang('es')}>ES</button>
          <button type="button" onClick={() => setLang('ja')}>JA</button>
          <SpeakButton text="こんにちは" label="Listen" />
        </div>
      )
    }

    renderWithAnnouncer(<SwitchableSpeak />)
    await user.click(screen.getByRole('button', { name: 'Listen' }))
    act(() => {
      lastUtterance!.onerror?.({ error: 'synthesis-failed' })
    })

    await waitFor(() => {
      const feedback = visibleText('Could not play audio.')
      expect(feedback).toBeDefined()
      expect(feedback).not.toHaveAttribute('role')
      expect(politeSlots()).toContain('Could not play audio.')
    })

    await user.click(screen.getByRole('button', { name: 'ES' }))
    await waitFor(() => {
      expect(visibleText('No se pudo reproducir el audio.')).toBeDefined()
    })

    await user.click(screen.getByRole('button', { name: 'JA' }))
    await waitFor(() => {
      expect(visibleText('音声を再生できませんでした。')).toBeDefined()
    })
  })
})

describe('JapaneseTextarea IME recovery', () => {
  function ImeHarness() {
    const [value, setValue] = useState('')
    const ref = useRef<HTMLTextAreaElement>(null)
    return <JapaneseTextarea value={value} onValueChange={setValue} ime textareaRef={ref} aria-label="IME input" />
  }

  it('clears converting state when the worker fails during conversion', async () => {
    FakeWorker.instances = []
    vi.stubGlobal('Worker', FakeWorker as unknown as typeof Worker)
    vi.spyOn(dictionary, 'getImeCommonWords').mockResolvedValue([])
    const user = userEvent.setup({ delay: null })

    render(<ImeHarness />)
    const area = screen.getByLabelText('IME input') as HTMLTextAreaElement
    await user.click(area)
    await user.type(area, 'neko')
    await user.keyboard(' ')

    await waitFor(() => {
      expect(screen.getByText('Converting…')).toBeInTheDocument()
    })

    // Crash the worker while conversion is in flight.
    await act(async () => {
      FakeWorker.instances[0]?.onerror?.({ message: 'worker failed', preventDefault() {} } as unknown as ErrorEvent)
    })

    await waitFor(() => {
      expect(screen.queryByText('Converting…')).toBeNull()
    })
  })
})
