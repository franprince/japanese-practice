// Spotify links → titles and track lyrics, through /api/reader/spotify with a browser oEmbed fallback.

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

// A `label : name` credit (作詞 : Ayase, 制作人 : …, Produced by: …): a short label without kana, then a colon.
const CREDIT_LINE = /^(?:[^\s:：\p{Script=Hiragana}\p{Script=Katakana}]{1,12}\s?){1,3}[:：]\s*\S/u
const TIME_TAG = /\[(\d+):(\d+(?:\.\d+)?)\]/g
// `[ar:Artist]`, `[offset:+200]`… header tags, and the JSON credit rows NetEase sometimes puts first.
const ID_TAG = /^\[[a-z#]+:[^\]]*\]$|^\{.*\}$/i
// Word-level timings of enhanced LRC: `<00:12.34>`.
const WORD_TAG = /<\d+:\d+(?:\.\d+)?>/g

/**
 * Turns LRC lyrics into plain text: drops timestamps, header tags and leading credit lines,
 * and orders lines by time so a line stamped for several moments (a repeated chorus) appears each time.
 * Keeps explicit blank lines, or inserts stanza breaks when the timestamps jump by >= 15s.
 */
export function parseLrc(raw: string): string {
  const entries: { time: number; text: string; timed: boolean }[] = []
  let lastTime = 0
  let seenText = false
  for (const rawLine of raw.replace(/\r\n?/g, '\n').split('\n')) {
    const line = rawLine.trim()
    if (ID_TAG.test(line)) continue
    const times = [...line.matchAll(TIME_TAG)].map((m) => Number(m[1]) * 60 + Number(m[2]))
    const text = line.replace(TIME_TAG, '').replace(WORD_TAG, '').trim()
    if (!seenText && CREDIT_LINE.test(text)) continue
    if (text) seenText = true
    // An untimed line stays right after the line before it.
    if (times.length === 0) entries.push({ time: lastTime, text, timed: false })
    for (const time of times) entries.push({ time, text, timed: true })
    if (times[0] !== undefined) lastTime = times[0]
  }
  entries.sort((a, b) => a.time - b.time)

  const first = entries.findIndex((e) => e.text)
  const last = entries.findLastIndex((e) => e.text)
  const hasExplicitBlanks = entries.some((e, i) => !e.text && i > first && i < last)

  const lines: string[] = []
  let prevTime: number | undefined
  for (const entry of entries) {
    if (!entry.text) {
      if (hasExplicitBlanks && lines.length > 0 && lines[lines.length - 1] !== '') lines.push('')
      continue
    }
    if (!hasExplicitBlanks && prevTime !== undefined && entry.timed && entry.time - prevTime >= 15 && lines[lines.length - 1] !== '') {
      lines.push('')
    }
    lines.push(entry.text)
    if (entry.timed) prevTime = entry.time
  }

  while (lines[lines.length - 1] === '') lines.pop()
  return lines.join('\n')
}

/** The canonical link when the text is nothing but a Spotify link or URI. */
export function parseSpotifyLink(text: string): SpotifyLink | undefined {
  const m = LINK.exec(text.trim()) ?? URI.exec(text.trim())
  if (!m) return undefined
  const kind = m[1]!.toLowerCase()
  return { kind, url: `https://open.spotify.com/${kind}/${m[2]}` }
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

const SPOTIFY_ERROR_CODES = new Set<SpotifyErrorCode>([
  'invalid_link',
  'not_found',
  'load_failed',
  'parse_failed',
  'rate_limited',
  'lyrics_unsupported',
  'lyrics_unavailable',
  'lyrics_failed',
])

function parseSpotifyErrorCode(value: unknown): SpotifyErrorCode | undefined {
  return typeof value === 'string' && SPOTIFY_ERROR_CODES.has(value as SpotifyErrorCode)
    ? (value as SpotifyErrorCode)
    : undefined
}

export class SpotifyError extends Error {
  readonly code: SpotifyErrorCode

  constructor(code: SpotifyErrorCode, message: string) {
    super(message)
    this.name = 'SpotifyError'
    this.code = code
  }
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

async function read(res: Response): Promise<SpotifyInfo> {
  const data = await res.json().catch(() => ({}))
  const parsedCode = parseSpotifyErrorCode(data.code)
  if (res.status === 404) {
    throw new SpotifyError(
      parsedCode ?? 'not_found',
      typeof data.error === 'string' ? data.error : 'Spotify has nothing at this link',
    )
  }
  if (!res.ok) {
    const code: SpotifyErrorCode = parsedCode ?? (res.status === 429 ? 'rate_limited' : 'load_failed')
    throw new SpotifyError(code, typeof data.error === 'string' ? data.error : `Spotify answered ${res.status}`)
  }
  const title = data.title
  if (typeof title !== 'string' || !title) {
    throw new SpotifyError('parse_failed', 'Spotify sent no title')
  }
  const info: SpotifyInfo = { title, thumbnail: data.thumbnail_url ?? data.thumbnail }
  if (typeof data.artist === 'string' && data.artist) info.artist = data.artist
  return info
}

const isJson = (res?: Response) => !!res?.headers.get('content-type')?.includes('json')

const SPOTIFY_INFO_SESSION_KEY = 'reader-cache-spotify-info'
const SPOTIFY_LYRICS_SESSION_KEY = 'reader-cache-spotify-lyrics'
const HIT_TTL_MS = 86_400_000
const MISS_TTL_MS = 600_000
const MAX_INFO_ENTRIES = 50
const MAX_INFO_BYTES = 64 * 1024
const MAX_LYRICS_ENTRIES = 30
const MAX_LYRICS_BYTES = 256 * 1024

interface ClientCacheEntry<T> {
  value: T
  expiresAt: number
}

const byteEncoder = new TextEncoder()
const byteLength = (text: string) => byteEncoder.encode(text).byteLength

function getSessionStorage(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage
  } catch {
    return null
  }
}

class BoundedSessionCache<T> {
  private readonly entries = new Map<string, ClientCacheEntry<T>>()
  private hydrated = false

  constructor(
    private readonly storageKey: string,
    private readonly maxEntries: number,
    private readonly maxBytes: number,
    private readonly validate: (value: unknown) => value is T,
  ) {}

  private hydrate(): void {
    if (this.hydrated) return
    this.hydrated = true
    const storage = getSessionStorage()
    if (!storage) return
    try {
      const raw = storage.getItem(this.storageKey)
      if (!raw) return
      const parsed: unknown = JSON.parse(raw)
      if (!Array.isArray(parsed)) {
        storage.removeItem(this.storageKey)
        return
      }
      const now = Date.now()
      for (const item of parsed) {
        if (!Array.isArray(item) || item.length !== 2) continue
        const [key, entry] = item as [unknown, unknown]
        if (typeof key !== 'string' || !entry || typeof entry !== 'object') continue
        const { value, expiresAt } = entry as { value?: unknown; expiresAt?: unknown }
        if (typeof expiresAt !== 'number' || expiresAt <= now) continue
        if (!this.validate(value)) continue
        this.entries.set(key, { value, expiresAt })
      }
      this.enforceBounds()
    } catch {
      // Ignore corrupted or inaccessible sessionStorage.
    }
  }

  private enforceBounds(): string {
    const now = Date.now()
    for (const [key, entry] of this.entries) {
      if (entry.expiresAt <= now) this.entries.delete(key)
    }
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value
      if (oldest === undefined) break
      this.entries.delete(oldest)
    }
    let serialized = JSON.stringify([...this.entries.entries()])
    while (this.entries.size > 0 && byteLength(serialized) > this.maxBytes) {
      const oldest = this.entries.keys().next().value
      if (oldest === undefined) break
      this.entries.delete(oldest)
      serialized = JSON.stringify([...this.entries.entries()])
    }
    return serialized
  }

  private persist(): void {
    const storage = getSessionStorage()
    if (!storage) return
    let serialized = this.enforceBounds()
    try {
      storage.setItem(this.storageKey, serialized)
    } catch {
      // Drop oldest entries on quota error and retry once.
      while (this.entries.size > 1) {
        const oldest = this.entries.keys().next().value
        if (oldest === undefined) break
        this.entries.delete(oldest)
      }
      try {
        serialized = JSON.stringify([...this.entries.entries()])
        storage.setItem(this.storageKey, serialized)
      } catch {
        // Keep in-memory cache even if sessionStorage is full or blocked.
      }
    }
  }

  get(key: string): { hit: true; value: T } | { hit: false } {
    this.hydrate()
    const entry = this.entries.get(key)
    if (!entry) return { hit: false }
    if (entry.expiresAt <= Date.now()) {
      this.entries.delete(key)
      this.persist()
      return { hit: false }
    }
    this.entries.delete(key)
    this.entries.set(key, entry)
    return { hit: true, value: entry.value }
  }

  set(key: string, value: T, ttlMs: number): void {
    this.hydrate()
    if (ttlMs <= 0) return
    this.entries.delete(key)
    this.entries.set(key, { value, expiresAt: Date.now() + ttlMs })
    this.persist()
  }

  clear(): void {
    this.entries.clear()
    this.hydrated = false
    const storage = getSessionStorage()
    try {
      storage?.removeItem(this.storageKey)
    } catch {
      // Ignore storage removal errors.
    }
  }
}

function isSpotifyInfo(value: unknown): value is SpotifyInfo {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  return (
    typeof record.title === 'string' &&
    record.title.length > 0 &&
    (record.artist === undefined || typeof record.artist === 'string') &&
    (record.thumbnail === undefined || typeof record.thumbnail === 'string')
  )
}

function isCachedLyrics(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}

const infoCache = new BoundedSessionCache<SpotifyInfo>(
  SPOTIFY_INFO_SESSION_KEY,
  MAX_INFO_ENTRIES,
  MAX_INFO_BYTES,
  isSpotifyInfo,
)

const lyricsCache = new BoundedSessionCache<string | null>(
  SPOTIFY_LYRICS_SESSION_KEY,
  MAX_LYRICS_ENTRIES,
  MAX_LYRICS_BYTES,
  isCachedLyrics,
)

/** Clears in-memory and sessionStorage Spotify metadata and lyrics caches. Intended for unit tests. */
export function resetSpotifyCacheForTests(): void {
  infoCache.clear()
  lyricsCache.clear()
}

export async function fetchSpotifyInfo(link: SpotifyLink, signal?: AbortSignal): Promise<SpotifyInfo> {
  signal?.throwIfAborted()
  const cached = infoCache.get(link.url)
  if (cached.hit) return cached.value

  const q = encodeURIComponent(link.url)
  let res: Response | undefined
  try {
    res = await fetch(`/api/reader/spotify?url=${q}`, { signal })
  } catch (err) {
    if (signal?.aborted) throw err
  }
  let info: SpotifyInfo
  if (isJson(res)) {
    info = await read(res!)
  } else {
    // Without our function (GitHub Pages, vite preview) the route is missing or unreachable: ask Spotify directly.
    let direct: Response
    try {
      direct = await fetch(`https://open.spotify.com/oembed?url=${q}`, { signal })
    } catch (err) {
      if (signal?.aborted) throw err
      throw new SpotifyError('load_failed', 'Could not load Spotify details')
    }
    info = await read(direct)
  }
  signal?.throwIfAborted()
  // A track without its artist means the server could not read Spotify's embed page; retry it soon.
  infoCache.set(link.url, info, link.kind === 'track' && !info.artist ? MISS_TTL_MS : HIT_TTL_MS)
  return info
}

/** A song's lyrics as plain text, or undefined when no source has them. Only our function can look them up. */
export async function fetchSpotifyLyrics(link: SpotifyLink, signal?: AbortSignal): Promise<string | undefined> {
  signal?.throwIfAborted()
  const cached = lyricsCache.get(link.url)
  if (cached.hit) return cached.value ?? undefined

  let res: Response
  try {
    res = await fetch(`/api/reader/spotify?url=${encodeURIComponent(link.url)}&lyrics=1`, { signal })
  } catch (err) {
    if (signal?.aborted) throw err
    throw new SpotifyError('lyrics_failed', 'Could not load lyrics')
  }
  if (!isJson(res)) throw new SpotifyError('lyrics_unavailable', 'Lyrics are not available on this site')
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const parsedCode = parseSpotifyErrorCode(data.code)
    const code: SpotifyErrorCode = parsedCode ?? (res.status === 429 ? 'rate_limited' : 'lyrics_failed')
    throw new SpotifyError(code, typeof data.error === 'string' ? data.error : `Lyrics lookup failed (${res.status})`)
  }
  const lyrics = typeof data.lyrics === 'string' && data.lyrics.trim() ? data.lyrics.trim() : undefined
  signal?.throwIfAborted()
  // An incomplete miss means a provider timed out, so the track may still have lyrics: do not remember it.
  if (lyrics || data.incomplete !== true) lyricsCache.set(link.url, lyrics ?? null, lyrics ? HIT_TTL_MS : MISS_TTL_MS)
  return lyrics
}
