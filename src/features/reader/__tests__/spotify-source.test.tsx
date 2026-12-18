import { afterEach, describe, expect, it } from 'bun:test'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState, type ReactNode } from 'react'
import { I18nProvider, useI18n } from '@/lib/i18n'
import { LiveAnnouncerProvider } from '@/components/ui/live-region'
import { SpotifySource, type LyricsState, type SpotifyState } from '../reader-app'
import { vi } from './vi'

const withI18n = (ui: ReactNode) => (
  <I18nProvider initialLang="en">
    <LiveAnnouncerProvider>{ui}</LiveAnnouncerProvider>
  </I18nProvider>
)

afterEach(() => {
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
    expect(screen.getByText('No lyrics found', { selector: '.ink-card > span' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Load song lyrics' })).toBeNull()

    const onRequestLyrics = vi.fn()
    rerender(withI18n(<SpotifySource state={song({ status: 'error', code: 'lyrics_failed' })} onRequestLyrics={onRequestLyrics} />))
    const lyricsError = screen.getByText('Could not load lyrics', { selector: '.ink-card > span' })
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

    expect(polite()).toContain('Working')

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
    expect(screen.getByText('Lyrics are not available on this site', { selector: '.ink-card > span' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'ES' }))
    await waitFor(() => {
      expect(screen.getByText('Spotify: Demasiadas solicitudes, intenta de nuevo más tarde', { selector: 'p' })).toBeInTheDocument()
      expect(screen.getByText('Las letras no están disponibles en este sitio', { selector: '.ink-card > span' })).toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: 'JA' }))
    await waitFor(() => {
      expect(screen.getByText('Spotify: リクエストが多すぎます。しばらくしてからもう一度お試しください', { selector: 'p' })).toBeInTheDocument()
      expect(screen.getByText('このサイトでは歌詞を利用できません', { selector: '.ink-card > span' })).toBeInTheDocument()
    })
  })
})
