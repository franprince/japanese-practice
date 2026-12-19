import { LiveAnnouncerProvider } from '@/components/ui/live-region'
import { I18nProvider, type Language } from '@/lib/i18n'
import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ReaderApp from '../reader-app'
import * as dictionary from '../lib/dictionary'
import * as languages from '../lib/languages'
import * as spotify from '../lib/spotify'
import * as tokenizer from '../lib/tokenizer'

const REMEMBER_WORD: dictionary.Word = {
  id: 1,
  kanji: ['覚える'],
  kana: ['おぼえる'],
  senses: [{ pos: ['verb'], glosses: ['to remember', 'to memorize'], notes: [] }],
  common: true,
  jlpt: 'N5',
}

let restoreMocks: () => void
let searchEnglishSpy: ReturnType<typeof spyOn>
let fetchSpotifyInfoSpy: ReturnType<typeof spyOn>

beforeEach(() => {
  const win = window as unknown as { happyDOM?: { setURL: (url: string) => void } }
  win.happyDOM?.setURL('http://localhost/analyzer')
  const replaceState = spyOn(window.history, 'replaceState').mockImplementation(() => {})
  const core = spyOn(dictionary, 'loadCore').mockResolvedValue({ words: 'test', kanji: 'test' } as never)
  const rest = spyOn(dictionary, 'loadRest').mockResolvedValue(0 as never)
  searchEnglishSpy = spyOn(dictionary, 'searchEnglishAsync').mockImplementation(async (query: string) =>
    query.trim().toLowerCase() === 'to remember' ? [REMEMBER_WORD] : [],
  )
  const warm = spyOn(tokenizer, 'warmUp').mockResolvedValue(undefined)
  const langs = spyOn(languages, 'detectLanguages').mockResolvedValue({
    languages: [],
    translationConfigured: false,
    detected: 'en',
  })
  fetchSpotifyInfoSpy = spyOn(spotify, 'fetchSpotifyInfo').mockResolvedValue({
    title: '花鬘',
    artist: '植田真梨恵',
  })

  restoreMocks = () => {
    replaceState.mockRestore()
    core.mockRestore()
    rest.mockRestore()
    searchEnglishSpy.mockRestore()
    warm.mockRestore()
    langs.mockRestore()
    fetchSpotifyInfoSpy.mockRestore()
  }
})

afterEach(() => {
  cleanup()
  restoreMocks()
  localStorage.clear()
})

function announced() {
  return Array.from(document.querySelectorAll('[data-live-announcer] [role="status"]'))
    .map((region) => region.textContent)
    .join(' ')
}

function politeSlots() {
  return Array.from(document.querySelectorAll('[data-live-announcer] [role="status"]')).map(
    (region) => region.textContent,
  )
}

function assertiveSlots() {
  return Array.from(document.querySelectorAll('[data-live-announcer] [role="alert"]')).map(
    (region) => region.textContent,
  )
}

function visibleText(text: string) {
  return screen.getAllByText(text).find((el) => !el.closest('[data-live-announcer]'))
}

function pageAlerts() {
  return Array.from(document.querySelectorAll('[role="alert"]')).filter((el) => !el.closest('[data-live-announcer]'))
}

function spotifyBanner(title: string) {
  const heading = screen.getByText(title)
  expect(heading.closest('[role="status"]')).toBeNull()
  expect(heading.closest('[aria-live]')).toBeNull()
  const banner = heading.parentElement
  expect(banner).not.toBeNull()
  return banner as HTMLElement
}

function renderReader(lang: Language) {
  return render(
    <I18nProvider initialLang={lang}>
      <LiveAnnouncerProvider>
        <ReaderApp title={lang === 'es' ? 'Analizador de textos' : 'Text Analyzer'} />
      </LiveAnnouncerProvider>
    </I18nProvider>,
  )
}

describe('Inline Spotify validation guidance', () => {
  it('shows an inline status card for malformed Spotify links in English without highlighting English or calling searchEnglishAsync', async () => {
    const user = userEvent.setup()
    renderReader('en')

    const textarea = screen.getByLabelText('Text to read')
    fireEvent.change(textarea, { target: { value: 'https://open.spotify.com/track/notavalidtrackid999' } })

    const banner = spotifyBanner("This doesn't look like a valid Spotify link")
    expect(banner).toHaveTextContent('open.spotify.com/track/')
    expect(banner).toHaveTextContent('spotify:track:')
    expect(banner.querySelector('button')).toBeNull()
    expect(pageAlerts()).toEqual([])
    await waitFor(() => {
      expect(announced()).toContain("This doesn't look like a valid Spotify link")
      expect(announced()).toContain('open.spotify.com/track/')
    })
    expect(textarea).toHaveAttribute('aria-invalid', 'true')
    expect(textarea).toHaveAccessibleDescription(/open\.spotify\.com\/track\//)

    const englishRadio = screen.getByRole('radio', { name: 'English' })
    expect(englishRadio).not.toHaveAttribute('data-detected', 'true')
    expect(screen.queryByText('No matches')).toBeNull()

    // Wait past the 280ms analysis debounce to ensure searchEnglishAsync is never triggered.
    await new Promise((r) => setTimeout(r, 350))
    expect(searchEnglishSpy).not.toHaveBeenCalled()

    // Clicking "Try example song" loads the sample track and clears the warning.
    await user.click(screen.getByRole('button', { name: 'Try example song' }))
    await waitFor(() => {
      expect(screen.queryByText("This doesn't look like a valid Spotify link")).toBeNull()
      expect(screen.getByText('花鬘 · 植田真梨恵')).toBeInTheDocument()
    })
    expect(textarea).not.toHaveAttribute('aria-invalid')
    expect(textarea).not.toHaveAttribute('aria-describedby')
    expect(fetchSpotifyInfoSpy).toHaveBeenCalledWith(
      { kind: 'track', url: 'https://open.spotify.com/track/2hoKhipu6bG2FpYDXLUk7v' },
      expect.anything(),
    )
  })

  it('shows a localized status card for shortened spotify.link URLs in Spanish and supports Clear', async () => {
    const user = userEvent.setup()
    renderReader('es')

    const textarea = screen.getByLabelText('Texto para leer')
    fireEvent.change(textarea, { target: { value: 'https://spotify.link/abc123XYZ' } })

    const banner = spotifyBanner('No se admiten enlaces acortados de Spotify')
    expect(banner).toHaveTextContent('open.spotify.com/track/')
    expect(pageAlerts()).toEqual([])
    await waitFor(() => {
      expect(announced()).toContain('No se admiten enlaces acortados de Spotify')
      expect(announced()).toContain('open.spotify.com/track/')
    })
    expect(textarea).toHaveAttribute('aria-invalid', 'true')

    const englishRadio = screen.getByRole('radio', { name: 'Inglés' })
    expect(englishRadio).not.toHaveAttribute('data-detected', 'true')

    const clearButtons = screen.getAllByRole('button', { name: 'Limpiar' })
    await user.click(clearButtons[clearButtons.length - 1]!)
    expect(textarea).toHaveValue('')
    expect(screen.queryByText('No se admiten enlaces acortados de Spotify')).toBeNull()
  })
})

describe('English lookup empty-state guidance', () => {
  it('shows localized Spanish guidance for Spanish queries with Try English example and Open in DeepL actions', async () => {
    const user = userEvent.setup()
    renderReader('es')

    const textarea = screen.getByLabelText('Texto para leer')
    fireEvent.change(textarea, { target: { value: 'quiero recordar' } })

    const heading = await screen.findByText('Sin resultados en el diccionario en inglés')
    expect(heading.closest('[role="status"]')).toBeNull()
    expect(screen.getByText(/solo busca significados en inglés/, { selector: 'p' })).toBeInTheDocument()
    await waitFor(() => expect(announced()).toContain('Sin resultados en el diccionario en inglés'))
    expect(searchEnglishSpy).toHaveBeenCalledWith('quiero recordar')

    const deepl = screen.getByRole('link', { name: 'Abrir en DeepL' })
    expect(deepl).toHaveAttribute('href', 'https://www.deepl.com/translator#es/ja/quiero%20recordar')
    expect(deepl).toHaveAttribute('target', '_blank')

    await user.click(screen.getByRole('button', { name: 'Probar ejemplo en inglés' }))
    expect(textarea).toHaveValue('to remember')
    await waitFor(() => {
      expect(screen.getByText('to remember; to memorize')).toBeInTheDocument()
      expect(screen.queryByText('Sin resultados en el diccionario en inglés')).toBeNull()
    })
  })

  it('shows English guidance card with working recovery actions in English locale', async () => {
    const user = userEvent.setup()
    renderReader('en')

    const textarea = screen.getByLabelText('Text to read')
    fireEvent.change(textarea, { target: { value: 'quiero recordar' } })

    const heading = await screen.findByText('No matches in the English dictionary')
    expect(heading.closest('[role="status"]')).toBeNull()
    expect(screen.getByText(/Dictionary lookup searches English meanings only/, { selector: 'p' })).toBeInTheDocument()
    await waitFor(() => expect(announced()).toContain('No matches in the English dictionary'))
    expect(searchEnglishSpy).toHaveBeenCalledWith('quiero recordar')

    const deepl = screen.getByRole('link', { name: 'Open in DeepL' })
    expect(deepl).toHaveAttribute('href', 'https://www.deepl.com/translator#en/ja/quiero%20recordar')
    expect(deepl).toHaveAttribute('target', '_blank')

    await user.click(screen.getByRole('button', { name: 'Try English example' }))
    expect(textarea).toHaveValue('to remember')
    await waitFor(() => {
      expect(screen.getByText('to remember; to memorize')).toBeInTheDocument()
      expect(screen.queryByText('No matches in the English dictionary')).toBeNull()
    })
  })
})

describe('Reader transient status and error announcements', () => {
  it('announces repeated paste failures through LiveAnnouncerProvider without mounting an inline live span', async () => {
    const user = userEvent.setup()
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
    Object.defineProperty(navigator, 'clipboard', {
      value: { readText: async () => { throw new Error('Permission denied') } },
      configurable: true,
      writable: true,
      enumerable: true,
    })

    try {
      renderReader('en')
      const pasteButton = screen.getByRole('button', { name: 'Paste' })

      await user.click(pasteButton)
      await waitFor(() => {
        const feedback = visibleText('Clipboard blocked — use Ctrl/Cmd+V')
        expect(feedback).toBeDefined()
        expect(feedback).not.toHaveAttribute('role')
        expect(feedback).not.toHaveAttribute('aria-live')
        expect(politeSlots()).toEqual(['Clipboard blocked — use Ctrl/Cmd+V', ''])
      })

      await user.click(pasteButton)
      await waitFor(() => {
        expect(politeSlots()).toEqual(['', 'Clipboard blocked — use Ctrl/Cmd+V'])
      })
    } finally {
      if (original) Object.defineProperty(navigator, 'clipboard', original)
      else Reflect.deleteProperty(navigator, 'clipboard')
    }
  })

  it('announces dictionary load failure assertively without mounting an inline role="alert"', async () => {
    const failCore = spyOn(dictionary, 'loadCore').mockImplementationOnce(async () => {
      throw new Error('network error')
    })

    try {
      const user = userEvent.setup()
      renderReader('en')
      await user.type(screen.getByLabelText('Text to read'), 'water')
      await waitFor(() => {
        const cardText = visibleText('The dictionary could not be loaded. Please try again.')
        expect(cardText).toBeDefined()
        expect(cardText?.closest('[role="alert"]')).toBeNull()
        expect(pageAlerts()).toEqual([])
        expect(assertiveSlots()).toContain('The dictionary could not be loaded. Please try again.')
      })
    } finally {
      failCore.mockRestore()
    }
  })

  it('announces analysis failure assertively without mounting an inline role="alert"', async () => {
    searchEnglishSpy.mockImplementationOnce(async () => {
      throw new Error('boom')
    })

    renderReader('en')
    const textarea = screen.getByLabelText('Text to read')
    fireEvent.change(textarea, { target: { value: 'hello world' } })

    await waitFor(() => {
      const cardText = visibleText('Could not analyze this text. Please try again.')
      expect(cardText).toBeDefined()
      expect(cardText?.closest('[role="alert"]')).toBeNull()
      expect(pageAlerts()).toEqual([])
      expect(assertiveSlots()).toContain('Could not analyze this text. Please try again.')
    })
  })

  it('renders and announces localized Spanish analysis failure without mounting an inline role="alert"', async () => {
    searchEnglishSpy.mockImplementationOnce(async () => {
      throw new Error('boom')
    })

    renderReader('es')
    const textarea = screen.getByLabelText('Texto para leer')
    fireEvent.change(textarea, { target: { value: 'hello world' } })

    await waitFor(() => {
      const cardText = visibleText('No se pudo analizar el texto. Vuelve a intentarlo.')
      expect(cardText).toBeDefined()
      expect(cardText?.closest('[role="alert"]')).toBeNull()
      expect(pageAlerts()).toEqual([])
      expect(assertiveSlots()).toContain('No se pudo analizar el texto. Vuelve a intentarlo.')
    })
  })
})
