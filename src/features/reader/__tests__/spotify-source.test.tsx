import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState, type ReactNode } from 'react'
import { LiveAnnouncerProvider } from '@/components/ui/live-region'
import { I18nProvider, useI18n } from '@/lib/i18n'
import ReaderApp, { SpotifySource, type LyricsState, type SpotifyState } from '../reader-app'
import * as dictionary from '../lib/dictionary'
import * as languages from '../lib/languages'
import * as spotify from '../lib/spotify'
import * as tokenizer from '../lib/tokenizer'
import { vi } from './vi'

const withI18n = (ui: ReactNode) => (
  <I18nProvider initialLang="en">
    <LiveAnnouncerProvider>{ui}</LiveAnnouncerProvider>
  </I18nProvider>
)

afterEach(() => {
  cleanup()
  localStorage.clear()
})

const link = { kind: 'track', url: 'https://open.spotify.com/track/2hoKhipu6bG2FpYDXLUk7v' }
const song = (lyrics?: LyricsState): SpotifyState => ({
  status: 'done',
  link,
  title: '花鬘',
  artist: '植田真梨恵',
  thumbnail: 'https://i.scdn.co/x',
  lyrics,
})

function SpotifySourceHarness({ state }: { state: SpotifyState }) {
  const initialText = state.status === 'done' && state.lyrics?.status === 'done' ? state.lyrics.text : ''
  const [text, setText] = useState(initialText)
  return (
    <div>
      <SpotifySource state={state} activeText={text} onSelectText={setText} />
      <output aria-label="Active reader text">{text}</output>
    </div>
  )
}

describe('SpotifySource', () => {
  it('offers a button that requests the lyrics instead of loading them up front', async () => {
    const user = userEvent.setup()
    const onRequestLyrics = vi.fn()
    render(withI18n(<SpotifySource state={song()} activeText="花鬘" onRequestLyrics={onRequestLyrics} />))

    expect(screen.getByText('花鬘 · 植田真梨恵')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Show song lyrics' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Load song lyrics' }))
    expect(onRequestLyrics).toHaveBeenCalledTimes(1)
  })

  it('disables the button while the lyrics load', () => {
    render(withI18n(<SpotifySource state={song({ status: 'loading' })} onRequestLyrics={() => {}} />))
    const button = screen.getByRole('button', { name: 'Loading lyrics…' })
    expect(button).toBeDisabled()
    expect(button).not.toHaveAttribute('aria-label')
  })

  it('says when no lyrics were found and lets the user retry after an error', async () => {
    const { rerender } = render(withI18n(<SpotifySource state={song({ status: 'missing' })} onRequestLyrics={() => {}} />))
    expect(screen.getByText('No lyrics found', { selector: '.ink-card span' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Load song lyrics' })).toBeNull()

    const onRequestLyrics = vi.fn()
    rerender(withI18n(<SpotifySource state={song({ status: 'error', code: 'lyrics_failed' })} onRequestLyrics={onRequestLyrics} />))
    const lyricsError = screen.getByText('Could not load lyrics', { selector: '.ink-card span' })
    expect(lyricsError).toBeInTheDocument()
    expect(lyricsError).toHaveClass('text-destructive')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry loading song lyrics' }))
    expect(onRequestLyrics).toHaveBeenCalledTimes(1)
  })

  it('only offers lyrics for songs', () => {
    const album: SpotifyState = { status: 'done', link: { kind: 'album', url: 'https://open.spotify.com/album/2hoKhipu6bG2FpYDXLUk7v' }, title: 'Album' }
    render(withI18n(<SpotifySource state={album} onRequestLyrics={() => {}} />))
    expect(screen.queryByRole('button', { name: 'Load song lyrics' })).toBeNull()
  })

  it('lets the user toggle between loaded lyrics and the title', async () => {
    const user = userEvent.setup()
    render(withI18n(<SpotifySourceHarness state={song({ status: 'done', text: '手放した 花びらが\n音も無く 流れてく' })} />))

    expect(screen.getByRole('button', { name: 'Show song lyrics' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Show song title' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByRole('button', { name: 'Load song lyrics' })).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Show song title' }))
    expect(screen.getByRole('button', { name: 'Show song title' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('Active reader text')).toHaveTextContent('花鬘')

    await user.click(screen.getByRole('button', { name: 'Show song lyrics' }))
    expect(screen.getByLabelText('Active reader text')).toHaveTextContent('手放した 花びらが')
  })

  it('announces Spotify metadata errors via LiveAnnouncerProvider and keeps Retry and Open in Spotify outside role=alert', async () => {
    const user = userEvent.setup()
    const onRetry = vi.fn()
    const { container } = render(withI18n(
      <SpotifySource
        state={{ status: 'error', link, code: 'parse_failed' }}
        onRetry={onRetry}
      />
    ))

    const inlineLive = Array.from(container.querySelectorAll('[role="alert"], [role="status"]')).filter(
      (el) => !el.closest('[data-live-announcer]'),
    )
    expect(inlineLive).toHaveLength(0)

    const assertive = Array.from(container.querySelectorAll('[data-live-announcer] [role="alert"]')).map((el) => el.textContent)
    expect(assertive).toContain('Spotify: Could not read Spotify details')
    expect(screen.getByText('Spotify: Could not read Spotify details', { selector: 'p' })).toHaveClass('text-destructive')

    const retryButton = screen.getByRole('button', { name: 'Try loading the Spotify link again' })
    const openLink = screen.getByRole('link', { name: 'Open in Spotify' })
    expect(retryButton.closest('[role="alert"]')).toBeNull()
    expect(retryButton.closest('[role="status"]')).toBeNull()
    expect(openLink.closest('[role="alert"]')).toBeNull()
    expect(openLink.closest('[role="status"]')).toBeNull()

    await user.click(retryButton)
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('announces Spotify loading politely and lyrics transitions through LiveAnnouncerProvider', () => {
    const { container, rerender } = render(
      withI18n(<SpotifySource state={{ status: 'loading', link }} />),
    )

    const polite = () =>
      Array.from(container.querySelectorAll('[data-live-announcer] [role="status"]')).map((el) => el.textContent)
    const assertive = () =>
      Array.from(container.querySelectorAll('[data-live-announcer] [role="alert"]')).map((el) => el.textContent)

    expect(polite()).toContain('Loading Spotify track…')

    rerender(withI18n(<SpotifySource state={song({ status: 'loading' })} onRequestLyrics={() => {}} />))
    expect(polite()).toContain('Loading lyrics…')

    rerender(withI18n(<SpotifySource state={song({ status: 'error', code: 'lyrics_failed' })} onRequestLyrics={() => {}} />))
    expect(assertive()).toContain('Could not load lyrics')
  })

  it('updates localized Spotify and lyrics errors immediately when switching UI language', async () => {
    function SwitchableSpotifyErrors() {
      const { setLang } = useI18n()
      return (
        <div>
          <button type="button" onClick={() => setLang('es')}>ES</button>
          <button type="button" onClick={() => setLang('ja')}>JA</button>
          <SpotifySource state={{ status: 'error', link, code: 'rate_limited' }} />
          <SpotifySource state={song({ status: 'error', code: 'lyrics_unavailable' })} onRequestLyrics={() => {}} />
        </div>
      )
    }

    const user = userEvent.setup()
    render(withI18n(<SwitchableSpotifyErrors />))

    expect(screen.getByText('Spotify: Too many requests, please try again later', { selector: 'p' })).toBeInTheDocument()
    expect(screen.getByText('Lyrics are not available on this site', { selector: '.ink-card span' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'ES' }))
    await waitFor(() => {
      expect(screen.getByText('Spotify: Demasiadas solicitudes, intenta de nuevo más tarde', { selector: 'p' })).toBeInTheDocument()
      expect(screen.getByText('Las letras no están disponibles en este sitio', { selector: '.ink-card span' })).toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: 'JA' }))
    await waitFor(() => {
      expect(screen.getByText('Spotify: リクエストが多すぎます。しばらくしてからもう一度お試しください', { selector: 'p' })).toBeInTheDocument()
      expect(screen.getByText('このサイトでは歌詞を利用できません', { selector: '.ink-card span' })).toBeInTheDocument()
    })
  })

  it('renders a loading banner with localized status copy and a dismiss action while track metadata is pending', async () => {
    const user = userEvent.setup()
    const onDismiss = vi.fn()
    const { container } = render(withI18n(<SpotifySource state={{ status: 'loading', link }} onDismiss={onDismiss} />))

    const inlineLive = Array.from(container.querySelectorAll('[role="status"], [role="alert"], [aria-live]')).filter(
      (el) => !el.closest('[data-live-announcer]'),
    )
    expect(inlineLive).toHaveLength(0)

    const label = screen.getByText('Loading Spotify track…', { selector: '.ink-card span' })
    expect(label).toBeInTheDocument()
    expect(label.parentElement?.querySelector('svg')).not.toBeNull()

    const polite = Array.from(container.querySelectorAll('[data-live-announcer] [role="status"]')).map((el) => el.textContent)
    expect(polite).toContain('Loading Spotify track…')

    await user.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it('styles the Load lyrics button as a prominent bordered accent pill and shows the title status cue for tracks only', () => {
    const { rerender } = render(
      withI18n(<SpotifySource state={song()} activeText="花鬘" onRequestLyrics={() => {}} onDismiss={() => {}} />),
    )

    expect(screen.getByText('Analyzing title')).toBeInTheDocument()
    const loadButton = screen.getByRole('button', { name: 'Load song lyrics' })
    expect(loadButton).toHaveTextContent('Load lyrics')
    expect(loadButton).toHaveClass('rounded-full', 'border', 'bg-primary-soft', 'text-primary-soft-foreground')
    expect(loadButton.querySelector('svg')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeInTheDocument()

    const album: SpotifyState = {
      status: 'done',
      link: { kind: 'album', url: 'https://open.spotify.com/album/2hoKhipu6bG2FpYDXLUk7v' },
      title: 'Album',
    }
    rerender(withI18n(<SpotifySource state={album} activeText="Album" onRequestLyrics={() => {}} onDismiss={() => {}} />))
    expect(screen.queryByText('Analyzing title')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Load song lyrics' })).toBeNull()
  })

  it('renders both Lyrics and Title chips unpressed when activeText is edited away from both and restores either on click', async () => {
    const user = userEvent.setup()
    const onSelectText = vi.fn()
    const lyricsText = '手放した 花びらが\n音も無く 流れてく'
    render(
      withI18n(
        <SpotifySource
          state={song({ status: 'done', text: lyricsText })}
          activeText="手放した 花びらが"
          onSelectText={onSelectText}
        />,
      ),
    )

    const lyricsChip = screen.getByRole('button', { name: 'Show song lyrics' })
    const titleChip = screen.getByRole('button', { name: 'Show song title' })
    expect(lyricsChip).toHaveAttribute('aria-pressed', 'false')
    expect(titleChip).toHaveAttribute('aria-pressed', 'false')

    await user.click(lyricsChip)
    expect(onSelectText).toHaveBeenCalledWith(lyricsText)

    await user.click(titleChip)
    expect(onSelectText).toHaveBeenCalledWith('花鬘')
  })

  it('localizes loading copy, title status hint, Load lyrics label, and Dismiss button across EN, ES, and JA', async () => {
    function SwitchableSpotifyBanner() {
      const { setLang } = useI18n()
      return (
        <div>
          <button type="button" onClick={() => setLang('es')}>ES</button>
          <button type="button" onClick={() => setLang('ja')}>JA</button>
          <SpotifySource state={{ status: 'loading', link }} onDismiss={() => {}} />
          <SpotifySource state={song()} activeText="花鬘" onRequestLyrics={() => {}} onDismiss={() => {}} />
        </div>
      )
    }

    const user = userEvent.setup()
    render(withI18n(<SwitchableSpotifyBanner />))

    expect(screen.getByText('Loading Spotify track…', { selector: '.ink-card span' })).toBeInTheDocument()
    expect(screen.getByText('Analyzing title')).toBeInTheDocument()
    expect(screen.getByText('Load lyrics')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Dismiss' })).toHaveLength(2)

    await user.click(screen.getByRole('button', { name: 'ES' }))
    await waitFor(() => {
      expect(screen.getByText('Cargando canción de Spotify…', { selector: '.ink-card span' })).toBeInTheDocument()
      expect(screen.getByText('Analizando título')).toBeInTheDocument()
      expect(screen.getByText('Cargar letra')).toBeInTheDocument()
      expect(screen.getAllByRole('button', { name: 'Descartar' })).toHaveLength(2)
    })

    await user.click(screen.getByRole('button', { name: 'JA' }))
    await waitFor(() => {
      expect(screen.getByText('Spotifyの曲を読み込み中…', { selector: '.ink-card span' })).toBeInTheDocument()
      expect(screen.getByText('曲名を解析中')).toBeInTheDocument()
      expect(screen.getByText('歌詞を読み込む')).toBeInTheDocument()
      expect(screen.getAllByRole('button', { name: '閉じる' })).toHaveLength(2)
    })
  })
})

describe('ReaderApp persistent Spotify track banner', () => {
  let restoreMocks: () => void
  let fetchSpotifyInfoSpy: ReturnType<typeof spyOn>
  let fetchSpotifyLyricsSpy: ReturnType<typeof spyOn>

  beforeEach(() => {
    const win = window as unknown as { happyDOM?: { setURL: (url: string) => void } }
    win.happyDOM?.setURL('http://localhost/analyzer')
    const replaceState = spyOn(window.history, 'replaceState').mockImplementation(() => {})
    const core = spyOn(dictionary, 'loadCore').mockResolvedValue({ words: 'test', kanji: 'test' } as never)
    const rest = spyOn(dictionary, 'loadRest').mockResolvedValue(0 as never)
    const warm = spyOn(tokenizer, 'warmUp').mockResolvedValue(undefined)
    const tokenize = spyOn(tokenizer, 'tokenize').mockResolvedValue([])
    const langs = spyOn(languages, 'detectLanguages').mockResolvedValue({
      languages: [],
      translationConfigured: false,
      detected: 'en',
    })
    fetchSpotifyInfoSpy = spyOn(spotify, 'fetchSpotifyInfo')
    fetchSpotifyLyricsSpy = spyOn(spotify, 'fetchSpotifyLyrics')

    restoreMocks = () => {
      replaceState.mockRestore()
      core.mockRestore()
      rest.mockRestore()
      warm.mockRestore()
      tokenize.mockRestore()
      langs.mockRestore()
      fetchSpotifyInfoSpy.mockRestore()
      fetchSpotifyLyricsSpy.mockRestore()
    }
  })

  afterEach(() => {
    restoreMocks()
  })

  function renderReader() {
    return render(
      <I18nProvider initialLang="en">
        <LiveAnnouncerProvider>
          <ReaderApp title="Text Analyzer" />
        </LiveAnnouncerProvider>
      </I18nProvider>,
    )
  }

  it('shows loading banner on paste, persists across edits, loads lyrics on demand, and unmounts on Dismiss', async () => {
    let resolveInfo!: (value: spotify.SpotifyInfo) => void
    fetchSpotifyInfoSpy.mockImplementation(
      () => new Promise<spotify.SpotifyInfo>((resolve) => { resolveInfo = resolve }),
    )
    const fullLyrics = '手放した 花びらが\n音も無く 流れてく'
    fetchSpotifyLyricsSpy.mockResolvedValue(fullLyrics)

    const user = userEvent.setup()
    renderReader()

    const textarea = screen.getByLabelText('Text to read')
    fireEvent.change(textarea, { target: { value: link.url } })

    // Loading state renders immediately while fetchSpotifyInfo is pending.
    expect(screen.getByText('Loading Spotify track…', { selector: '.ink-card span' })).toBeInTheDocument()
    expect(fetchSpotifyLyricsSpy).not.toHaveBeenCalled()

    // Resolve track metadata once the lazy Spotify module invokes fetchSpotifyInfo.
    await waitFor(() => {
      expect(fetchSpotifyInfoSpy).toHaveBeenCalledTimes(1)
    })
    resolveInfo({ title: '花鬘', artist: '植田真梨恵' })
    await waitFor(() => {
      expect(screen.getByText('花鬘 · 植田真梨恵')).toBeInTheDocument()
      expect(screen.getByText('Analyzing title')).toBeInTheDocument()
    })
    expect(textarea).toHaveValue('花鬘')
    expect(fetchSpotifyLyricsSpy).not.toHaveBeenCalled()

    // Editing text keeps the track banner mounted and Load lyrics usable.
    fireEvent.change(textarea, { target: { value: '花鬘 2' } })
    expect(screen.getByText('花鬘 · 植田真梨恵')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Load song lyrics' })).toBeInTheDocument()

    // Clicking Load lyrics fetches lyrics on demand and updates textarea.
    await user.click(screen.getByRole('button', { name: 'Load song lyrics' }))
    await waitFor(() => {
      expect(textarea).toHaveValue(fullLyrics)
      expect(screen.getByRole('button', { name: 'Show song lyrics' })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByRole('button', { name: 'Show song title' })).toHaveAttribute('aria-pressed', 'false')
    })
    expect(fetchSpotifyLyricsSpy).toHaveBeenCalledTimes(1)

    // Editing away from loaded lyrics keeps banner visible with both chips unpressed.
    fireEvent.change(textarea, { target: { value: '手放した 花びらが' } })
    expect(screen.getByText('花鬘 · 植田真梨恵')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show song lyrics' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Show song title' })).toHaveAttribute('aria-pressed', 'false')

    // One click restores full lyrics.
    await user.click(screen.getByRole('button', { name: 'Show song lyrics' }))
    expect(textarea).toHaveValue(fullLyrics)

    // Clicking Dismiss unmounts the track banner while preserving the analyzed text.
    await user.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByText('花鬘 · 植田真梨恵')).toBeNull()
    expect(textarea).toHaveValue(fullLyrics)
  })

  it('drops the previous track banner once a different Spotify link is entered, even if that link never resolves', async () => {
    const otherLink = 'https://open.spotify.com/track/0123456789abcdefghijkl'
    fetchSpotifyInfoSpy.mockImplementation((requested: { url: string }) =>
      requested.url === link.url
        ? Promise.resolve({ title: '花鬘', artist: '植田真梨恵' })
        : new Promise<spotify.SpotifyInfo>(() => {}),
    )
    fetchSpotifyLyricsSpy.mockImplementation(() => new Promise<string>(() => {}))

    const user = userEvent.setup()
    renderReader()

    const textarea = screen.getByLabelText('Text to read')
    fireEvent.change(textarea, { target: { value: link.url } })
    await waitFor(() => {
      expect(screen.getByText('花鬘 · 植田真梨恵')).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: 'Load song lyrics' }))
    expect(screen.getByText('Loading lyrics…', { selector: '.ink-card span' })).toBeInTheDocument()

    fireEvent.change(textarea, { target: { value: otherLink } })
    expect(screen.getByText('Loading Spotify track…', { selector: '.ink-card span' })).toBeInTheDocument()

    fireEvent.change(textarea, { target: { value: '新しい日本語' } })
    expect(screen.queryByText('花鬘 · 植田真梨恵')).toBeNull()
    expect(screen.queryByText('Loading lyrics…', { selector: '.ink-card span' })).toBeNull()
  })

  it('resets a pending lyrics request when the same Spotify link is entered again', async () => {
    let infoCalls = 0
    fetchSpotifyInfoSpy.mockImplementation(() => {
      infoCalls += 1
      return infoCalls === 1
        ? Promise.resolve({ title: '花鬘', artist: '植田真梨恵' })
        : new Promise<spotify.SpotifyInfo>(() => {})
    })
    fetchSpotifyLyricsSpy.mockImplementation(() => new Promise<string>(() => {}))

    const user = userEvent.setup()
    renderReader()

    const textarea = screen.getByLabelText('Text to read')
    fireEvent.change(textarea, { target: { value: link.url } })
    await waitFor(() => {
      expect(screen.getByText('花鬘 · 植田真梨恵')).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: 'Load song lyrics' }))
    expect(screen.getByText('Loading lyrics…', { selector: '.ink-card span' })).toBeInTheDocument()

    fireEvent.change(textarea, { target: { value: `${link.url}?si=abc123` } })
    fireEvent.change(textarea, { target: { value: '新しい日本語' } })

    expect(screen.getByText('花鬘 · 植田真梨恵')).toBeInTheDocument()
    expect(screen.queryByText('Loading lyrics…', { selector: '.ink-card span' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Load song lyrics' })).toBeEnabled()
  })

  it('unmounts the track banner cleanly when clearing the textarea to empty', async () => {
    fetchSpotifyInfoSpy.mockResolvedValue({ title: '花鬘', artist: '植田真梨恵' })

    const user = userEvent.setup()
    renderReader()

    const textarea = screen.getByLabelText('Text to read')
    fireEvent.change(textarea, { target: { value: link.url } })

    await waitFor(() => {
      expect(screen.getByText('花鬘 · 植田真梨恵')).toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: 'Clear' }))
    expect(textarea).toHaveValue('')
    expect(screen.queryByText('花鬘 · 植田真梨恵')).toBeNull()

    // Typing unrelated text afterwards does not bring back the old track card.
    fireEvent.change(textarea, { target: { value: '新しい日本語' } })
    expect(screen.queryByText('花鬘 · 植田真梨恵')).toBeNull()
  })
})
