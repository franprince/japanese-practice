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

function pageAlerts() {
  return Array.from(document.querySelectorAll('[role="alert"]')).filter((el) => !el.closest('[data-live-announcer]'))
}

function spotifyStatus(title: string) {
  const status = screen.getByText(title).closest('[role="status"]')
  expect(status).not.toBeNull()
  expect(status).toHaveAttribute('aria-live', 'polite')
  return status as HTMLElement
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

    const status = spotifyStatus("This doesn't look like a valid Spotify link")
    expect(status).toHaveTextContent('open.spotify.com/track/')
    expect(status).toHaveTextContent('spotify:track:')
    expect(status.querySelector('button')).toBeNull()
    expect(pageAlerts()).toEqual([])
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

    const status = spotifyStatus('No se admiten enlaces acortados de Spotify')
    expect(status).toHaveTextContent('open.spotify.com/track/')
    expect(pageAlerts()).toEqual([])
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
