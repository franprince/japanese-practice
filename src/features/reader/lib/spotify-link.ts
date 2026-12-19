// Lightweight Spotify link parsing and input classification kept in the initial analyzer bundle.

const LINK = /^(?:https?:\/\/)?(?:www\.)?open\.spotify\.com\/(?:intl-[a-z-]+\/)?(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]{22})(?:[/?#]\S*)?$/i
const URI = /^spotify:(track|album|playlist|episode|show|artist):([A-Za-z0-9]{22})$/i
const SHORTENED_LINK = /^(?:https?:\/\/)?(?:www\.)?(?:spotify\.link|spoti\.fi)(?:[/?#]\S*)?$/i
const SPOTIFY_HOST = /^(?:https?:\/\/)?(?:www\.)?(?:open|play)\.spotify\.com(?:[/?#]\S*)?$/i
const SPOTIFY_URI = /^spotify:\S*$/i

export interface SpotifyLink {
  kind: string
  url: string
}

export type SpotifyInputClassification =
  | { status: 'valid'; link: SpotifyLink }
  | { status: 'shortened' }
  | { status: 'malformed' }
  | { status: 'none' }

export interface SpotifyInfo {
  title: string
  artist?: string
  thumbnail?: string
}

export type SpotifyErrorCode =
  | 'invalid_link'
  | 'not_found'
  | 'load_failed'
  | 'parse_failed'
  | 'rate_limited'
  | 'lyrics_unsupported'
  | 'lyrics_unavailable'
  | 'lyrics_failed'

/** The canonical link when the text is nothing but a Spotify link or URI. */
export function parseSpotifyLink(text: string): SpotifyLink | undefined {
  const m = LINK.exec(text.trim()) ?? URI.exec(text.trim())
  if (!m) return undefined
  const kind = m[1]!.toLowerCase()
  return { kind, url: `https://open.spotify.com/${kind}/${m[2]}` }
}

/** Classifies standalone Spotify input as valid, shortened, malformed, or non-Spotify text. */
export function classifySpotifyInput(text: string): SpotifyInputClassification {
  const trimmed = text.trim()
  if (!trimmed) return { status: 'none' }
  const link = parseSpotifyLink(trimmed)
  if (link) return { status: 'valid', link }
  if (SHORTENED_LINK.test(trimmed)) return { status: 'shortened' }
  if (SPOTIFY_HOST.test(trimmed) || SPOTIFY_URI.test(trimmed)) return { status: 'malformed' }
  return { status: 'none' }
}
