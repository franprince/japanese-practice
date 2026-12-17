// Reader API: fetches a Spotify link's metadata server-side, and a track's lyrics when asked with `&lyrics=1`.
// Only canonical open.spotify.com links are accepted, so it cannot be used as an open proxy.

import { japaneseGlyphs } from '@/features/reader/lib/japanese'
import { parseLrc, type SpotifyErrorCode } from '@/features/reader/lib/spotify'
import { SITE_URL } from '@/lib/seo'

import { createOriginCache } from '../cache'
import { checkRateLimit, hasUnexpectedParams, type RateLimitRule } from '../rateLimit'
import { trackMetaCache, type TrackMeta } from './trackMetaCache'

const ALLOWED = /^https:\/\/open\.spotify\.com\/(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]{22})$/
const ALLOWED_PARAMS = new Set(['url', 'lyrics'])
const SPOTIFY_LIMIT: RateLimitRule = {
  name: 'spotify',
  windowMs: 60_000,
  maxRequests: 15,
  globalMaxRequests: 60,
}
const NEXT_DATA = /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/
// Each upstream call gets its own budget, so one slow provider cannot hold the whole request.
const TIMEOUT_MS = 5000
// Cap each NetEase fallback attempt (search POST + lyric GETs) so a slow region cannot stall the request.
const NETEASE_TIMEOUT_MS = 2000
// Overall budget across all metadata and lyrics stages to stay safely under serverless timeouts.
const LYRICS_BUDGET_MS = 7500
// Start the unofficial NetEase fallback in parallel only if LRCLIB misses early or stalls past this delay.
const NETEASE_HEDGE_MS = 350
// Brief head-start for Stage 1 NetEase when Stage 1 LRCLIB misses early before starting Stage 2 concurrently.
const STAGE2_HEDGE_MS = 25
const HIT_TTL_MS = 86_400_000
const MISS_TTL_MS = 600_000
const CACHED = 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800'
// A missed lyrics lookup may be a provider hiccup; retry it soon instead of caching the miss for days.
const MISS = 'public, max-age=600, s-maxage=600'

type SpotifyCacheResult =
  | { ok: true; body: Record<string, unknown>; cacheControl: string }
  | { ok: false; buildResponse: () => Response }

const spotifyCache = createOriginCache<SpotifyCacheResult>({
  maxEntries: 500,
  maxBytes: 4 * 1024 * 1024,
  defaultTtlMs: HIT_TTL_MS,
})
// LRCLIB asks clients to name themselves, as registered there (nihongo-renshuu). A registered app raises our rate limit: the secret server key
// (LRCLIB_API_KEY) when it is set, else the app ID, which is public by design.
const LRCLIB_APP_ID = '3g92CwLUzSih4IfD2oSha_bj3FOfschwREUDIe3pSLM'
const lrclibHeaders = (): Record<string, string> => {
  const key = process.env.LRCLIB_API_KEY
  return {
    'User-Agent': `nihongo-renshuu (${SITE_URL}/analyzer)`,
    ...(key ? { 'Lrclib-Api-Key': key } : { 'Lrclib-App-Id': LRCLIB_APP_ID }),
  }
}

interface EmbedEntity {
  name?: string
  title?: string
  subtitle?: string
  duration?: number
  artists?: { name?: string }[]
  visualIdentity?: { image?: { url?: string }[] }
}

interface LrcLibItem {
  trackName?: string
  artistName?: string
  plainLyrics?: string
  syncedLyrics?: string
}

interface NetEaseSong {
  id?: number
  name?: string
  artists?: { name?: string }[]
}

/** What we know of a song to look up its lyrics: its names, Japanese ones first, and its length. */
interface Song {
  names: { title: string; artist?: string }[]
  /** Optional expanded list of spellings accepted when matching search results (defaults to `names`). */
  matchNames?: { title: string; artist?: string }[]
  durationSec?: number
}

const get = (url: string, init?: RequestInit) => {
  const timeout = AbortSignal.timeout(TIMEOUT_MS)
  const signal = init?.signal ? AbortSignal.any([timeout, init.signal]) : timeout
  return fetch(url, { ...init, signal })
}

/**
 * Runs candidate lookups concurrently while preserving strict priority order.
 * Aborts lower-priority siblings as soon as a valid result arrives, and returns
 * immediately once every higher-priority candidate has settled without a value.
 */
async function resolveFirstInOrder<T>(
  tasks: readonly ((signal: AbortSignal) => Promise<T | undefined>)[],
  parentSignal?: AbortSignal,
): Promise<T | undefined> {
  if (tasks.length === 0 || parentSignal?.aborted) return undefined

  const controllers = tasks.map(() => new AbortController())
  const settled = new Array<boolean>(tasks.length).fill(false)
  const values = new Array<T | undefined>(tasks.length).fill(undefined)

  let onParentAbort: (() => void) | undefined

  try {
    return await new Promise<T | undefined>((resolve) => {
      let done = false
      let bestIndex = tasks.length

      const abortFrom = (startIndex: number, reason?: unknown) => {
        for (let i = startIndex; i < controllers.length; i += 1) {
          if (!controllers[i]!.signal.aborted) {
            controllers[i]!.abort(reason)
          }
        }
      }

      const finish = (value: T | undefined) => {
        if (done) return
        done = true
        abortFrom(0)
        resolve(value)
      }

      const checkProgress = () => {
        if (done) return
        for (let i = 0; i < tasks.length; i += 1) {
          if (!settled[i]) return
          if (values[i] !== undefined) {
            finish(values[i])
            return
          }
        }
        finish(undefined)
      }

      onParentAbort = () => {
        abortFrom(0, parentSignal?.reason)
        finish(undefined)
      }

      parentSignal?.addEventListener('abort', onParentAbort, { once: true })

      for (let i = 0; i < tasks.length; i += 1) {
        const taskSignal = parentSignal
          ? AbortSignal.any([parentSignal, controllers[i]!.signal])
          : controllers[i]!.signal
        let promise: Promise<T | undefined>
        try {
          promise = tasks[i]!(taskSignal)
        } catch {
          settled[i] = true
          values[i] = undefined
          continue
        }
        void promise.then(
          (value) => {
            if (done) return
            settled[i] = true
            values[i] = value
            if (value !== undefined && i < bestIndex) {
              bestIndex = i
              abortFrom(i + 1)
            }
            checkProgress()
          },
          () => {
            if (done) return
            settled[i] = true
            values[i] = undefined
            checkProgress()
          },
        )
      }

      checkProgress()
    })
  } finally {
    if (onParentAbort) parentSignal?.removeEventListener('abort', onParentAbort)
    for (const controller of controllers) {
      if (!controller.signal.aborted) controller.abort()
    }
  }
}

const norm = (s?: string) => (s ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim()

/**
 * True when a candidate is the same song: one of its titles and, when we know them, a shared artist.
 * Either spelling counts, so 家入レオ on NetEase matches Spotify's Leo Ieiri.
 */
function sameSong(song: Song, title?: string, artists?: string[]): boolean {
  const candidates = song.matchNames ?? song.names
  if (!candidates.some((n) => norm(n.title) === norm(title))) return false
  const mine = candidates.map((n) => norm(n.artist)).filter(Boolean)
  if (mine.length === 0) return true
  const theirs = (artists ?? []).map(norm).filter(Boolean)
  return mine.some((m) => theirs.some((a) => a === m || a.split(/\s*[,&、]\s*/).includes(m)))
}

function parseEmbedHtml(html: string): TrackMeta | undefined {
  const match = NEXT_DATA.exec(html)
  if (!match?.[1]) return undefined
  try {
    const parsed = JSON.parse(match[1]) as {
      props?: { pageProps?: { state?: { data?: { entity?: EmbedEntity } } } }
    }
    const entity = parsed.props?.pageProps?.state?.data?.entity
    if (!entity) return undefined
    const listed = entity.artists?.map((a) => a.name?.trim()).filter((n): n is string => !!n) ?? []
    const subtitle = entity.subtitle?.trim()
    return {
      title: entity.title ?? entity.name,
      artists: listed.length ? listed : subtitle ? [subtitle] : [],
      durationSec: typeof entity.duration === 'number' && entity.duration > 0 ? Math.round(entity.duration / 1000) : undefined,
      thumbnail: entity.visualIdentity?.image?.[0]?.url,
    }
  } catch {
    return undefined
  }
}

// The embed page is not a public API; when Spotify changes it we fall back to the oEmbed title alone.
// With locale=ja it names Japanese artists and songs as written in Japanese (家入レオ, not Leo Ieiri).
async function fetchTrackMeta(trackId: string, locale?: 'ja', signal?: AbortSignal): Promise<TrackMeta | undefined> {
  const cacheKey = `${trackId}:${locale ?? 'default'}`
  return trackMetaCache.getOrFetch(
    cacheKey,
    async (upstreamSignal) => {
      try {
        const res = await get(`https://open.spotify.com/embed/track/${trackId}${locale ? `?locale=${locale}` : ''}`, {
          signal: upstreamSignal,
        })
        return res.ok ? parseEmbedHtml(await res.text()) : undefined
      } catch {
        return undefined
      }
    },
    signal,
  )
}

function extractLrcLibText(item?: LrcLibItem): string | undefined {
  if (item?.plainLyrics?.trim()) return item.plainLyrics.replace(/\r\n?/g, '\n').trim()
  if (item?.syncedLyrics?.trim()) return parseLrc(item.syncedLyrics) || undefined
  return undefined
}

async function lrcLibGet(song: Song, { title, artist }: Song['names'][number], signal?: AbortSignal): Promise<string | undefined> {
  if (!artist) return undefined
  const params = new URLSearchParams({ track_name: title, artist_name: artist })
  if (song.durationSec) params.set('duration', String(song.durationSec))
  const res = await get(`https://lrclib.net/api/get?${params}`, { headers: lrclibHeaders(), signal })
  return res.ok ? extractLrcLibText((await res.json()) as LrcLibItem) : undefined
}

async function lrcLibSearch(song: Song, { title, artist }: Song['names'][number], signal?: AbortSignal): Promise<string | undefined> {
  const params = new URLSearchParams({ track_name: title })
  if (artist) params.set('artist_name', artist)
  const res = await get(`https://lrclib.net/api/search?${params}`, { headers: lrclibHeaders(), signal })
  if (!res.ok) return undefined
  const list = (await res.json()) as unknown
  if (!Array.isArray(list)) return undefined
  for (const item of list as LrcLibItem[]) {
    if (!sameSong(song, item.trackName, item.artistName ? [item.artistName] : [])) continue
    const text = extractLrcLibText(item)
    if (text) return text
  }
  return undefined
}

async function fetchFromLrcLib(song: Song, signal?: AbortSignal): Promise<string | undefined> {
  // Every lookup for every spelling runs at once; earlier names and exact matches win.
  const tasks = song.names.flatMap((name) => [
    (taskSignal: AbortSignal) => lrcLibGet(song, name, taskSignal),
    (taskSignal: AbortSignal) => lrcLibSearch(song, name, taskSignal),
  ])
  return resolveFirstInOrder(tasks, signal)
}

async function fetchNetEaseLyric(id: number, signal?: AbortSignal): Promise<string | undefined> {
  // lv=-1 asks for the latest lyrics version; lv=1 comes back empty for songs that have newer ones.
  const lyricRes = await get(`https://music.163.com/api/song/lyric?id=${id}&lv=-1&kv=-1&tv=-1`, { signal })
  if (!lyricRes.ok) return undefined
  const raw = ((await lyricRes.json()) as { lrc?: { lyric?: string } }).lrc?.lyric
  const text = typeof raw === 'string' ? parseLrc(raw) : ''
  return text || undefined
}

// NetEase's web API is unofficial and may be unreachable from some regions; it is only a fallback.
async function fetchFromNetEase(song: Song, signal?: AbortSignal): Promise<string | undefined> {
  if (signal?.aborted) return undefined
  const { title, artist } = song.names[0]!
  const timeoutController = new AbortController()
  const timeoutTimer = setTimeout(
    () => timeoutController.abort(new DOMException('NetEase lookup timed out', 'TimeoutError')),
    NETEASE_TIMEOUT_MS,
  )
  const attemptSignal = signal ? AbortSignal.any([signal, timeoutController.signal]) : timeoutController.signal
  try {
    const searchRes = await get('https://music.163.com/api/search/get', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: 'https://music.163.com' },
      body: new URLSearchParams({ s: [title, artist].filter(Boolean).join(' '), type: '1', limit: '10' }),
      signal: attemptSignal,
    })
    if (!searchRes.ok || attemptSignal.aborted) return undefined
    const searchData = (await searchRes.json()) as { result?: { songs?: NetEaseSong[] } }
    const matches = (searchData.result?.songs ?? []).filter((s) => s.id && sameSong(song, s.name, s.artists?.map((a) => a.name ?? '')))
    // The same song is often listed more than once (single, album) and only some copies have lyrics.
    const tasks = matches.slice(0, 3).map((match) => (taskSignal: AbortSignal) => fetchNetEaseLyric(match.id!, taskSignal))
    return await resolveFirstInOrder(tasks, attemptSignal)
  } catch {
    return undefined
  } finally {
    clearTimeout(timeoutTimer)
  }
}

async function fetchLyricsWithHedge(song: Song, parentSignal?: AbortSignal): Promise<string | undefined> {
  if (parentSignal?.aborted) return undefined

  const lrcController = new AbortController()
  const netEaseController = new AbortController()
  const lrcSignal = parentSignal ? AbortSignal.any([parentSignal, lrcController.signal]) : lrcController.signal
  const netEaseSignal = parentSignal ? AbortSignal.any([parentSignal, netEaseController.signal]) : netEaseController.signal

  let hedgeTimer: ReturnType<typeof setTimeout> | undefined
  let onParentAbort: (() => void) | undefined

  try {
    return await new Promise<string | undefined>((resolve) => {
      let settled = false
      let lrcDone = false
      let netEaseDone = false
      let netEaseStarted = false

      const clearHedgeTimer = () => {
        if (hedgeTimer !== undefined) {
          clearTimeout(hedgeTimer)
          hedgeTimer = undefined
        }
      }

      const finish = (lyrics: string | undefined) => {
        if (settled) return
        settled = true
        clearHedgeTimer()
        lrcController.abort()
        netEaseController.abort()
        resolve(lyrics)
      }

      onParentAbort = () => {
        lrcController.abort(parentSignal?.reason)
        netEaseController.abort(parentSignal?.reason)
        finish(undefined)
      }

      const startNetEase = () => {
        if (settled || netEaseStarted) return
        netEaseStarted = true
        clearHedgeTimer()
        void fetchFromNetEase(song, netEaseSignal).then(
          (lyrics) => {
            netEaseDone = true
            if (settled) return
            if (lyrics) {
              finish(lyrics)
            } else if (lrcDone) {
              finish(undefined)
            }
          },
          () => {
            netEaseDone = true
            if (!settled && lrcDone) finish(undefined)
          },
        )
      }

      parentSignal?.addEventListener('abort', onParentAbort, { once: true })
      hedgeTimer = setTimeout(startNetEase, NETEASE_HEDGE_MS)

      void fetchFromLrcLib(song, lrcSignal).then(
        (lyrics) => {
          lrcDone = true
          if (settled) return
          if (lyrics) {
            finish(lyrics)
          } else if (!netEaseStarted) {
            startNetEase()
          } else if (netEaseDone) {
            finish(undefined)
          }
        },
        () => {
          lrcDone = true
          if (settled) return
          if (!netEaseStarted) {
            startNetEase()
          } else if (netEaseDone) {
            finish(undefined)
          }
        },
      )
    })
  } finally {
    if (hedgeTimer !== undefined) clearTimeout(hedgeTimer)
    if (onParentAbort) parentSignal?.removeEventListener('abort', onParentAbort)
    if (!lrcController.signal.aborted) lrcController.abort()
    if (!netEaseController.signal.aborted) netEaseController.abort()
  }
}

type OEmbedResult =
  | { ok: true; data: { title?: unknown; thumbnail_url?: unknown } }
  | { ok: false; status: number; invalidJson?: boolean }

async function fetchOEmbed(url: string, signal?: AbortSignal): Promise<OEmbedResult> {
  try {
    const res = await get(`https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`, { signal })
    if (!res.ok) return { ok: false, status: res.status }
    const data = (await res.json().catch(() => undefined)) as { title?: unknown; thumbnail_url?: unknown } | undefined
    if (!data || typeof data !== 'object') return { ok: false, status: 502, invalidJson: true }
    return { ok: true, data }
  } catch {
    return { ok: false, status: 504 }
  }
}

function spotifyErrorResponse(error: string, code: SpotifyErrorCode, status: number): Response {
  return Response.json({ error, code }, { status })
}

function oembedErrorResponse(oembed: Extract<OEmbedResult, { ok: false }>): Response {
  if (oembed.invalidJson) {
    return spotifyErrorResponse('Could not read Spotify details', 'parse_failed', 502)
  }
  return oembed.status === 404
    ? spotifyErrorResponse('Spotify has nothing at this link', 'not_found', 404)
    : spotifyErrorResponse('Could not load Spotify details', 'load_failed', 502)
}

/**
 * Runs Stage 1 (Japanese-locale LRCLIB with NetEase hedge) and races Stage 2 (default-locale embed + lookup)
 * concurrently against Stage 1 NetEase once Stage 1 LRCLIB misses, aborting all remaining requests on first hit.
 */
async function fetchStagedLyrics(
  jaSong: Song,
  runStage2: (signal: AbortSignal) => Promise<string | undefined>,
  parentSignal?: AbortSignal,
): Promise<string | undefined> {
  if (parentSignal?.aborted) return undefined

  const lrcController = new AbortController()
  const netEaseController = new AbortController()
  const stage2Controller = new AbortController()
  const lrcSignal = parentSignal ? AbortSignal.any([parentSignal, lrcController.signal]) : lrcController.signal
  const netEaseSignal = parentSignal ? AbortSignal.any([parentSignal, netEaseController.signal]) : netEaseController.signal
  const stage2Signal = parentSignal ? AbortSignal.any([parentSignal, stage2Controller.signal]) : stage2Controller.signal

  let hedgeTimer: ReturnType<typeof setTimeout> | undefined
  let stage2Timer: ReturnType<typeof setTimeout> | undefined
  let onParentAbort: (() => void) | undefined

  const clearHedgeTimer = () => {
    if (hedgeTimer !== undefined) {
      clearTimeout(hedgeTimer)
      hedgeTimer = undefined
    }
  }

  const clearStage2Timer = () => {
    if (stage2Timer !== undefined) {
      clearTimeout(stage2Timer)
      stage2Timer = undefined
    }
  }

  try {
    return await new Promise<string | undefined>((resolve) => {
      let settled = false
      let lrcDone = false
      let netEaseStarted = false
      let netEaseDone = false
      let stage2Started = false
      let stage2Done = false

      const finish = (lyrics: string | undefined) => {
        if (settled) return
        settled = true
        clearHedgeTimer()
        clearStage2Timer()
        lrcController.abort()
        netEaseController.abort()
        stage2Controller.abort()
        resolve(lyrics)
      }

      onParentAbort = () => {
        lrcController.abort(parentSignal?.reason)
        netEaseController.abort(parentSignal?.reason)
        stage2Controller.abort(parentSignal?.reason)
        finish(undefined)
      }

      const startStage2 = () => {
        if (settled || stage2Started) return
        stage2Started = true
        clearStage2Timer()
        void runStage2(stage2Signal).then(
          (lyrics) => {
            stage2Done = true
            if (settled) return
            if (lyrics) {
              finish(lyrics)
            } else if (lrcDone && netEaseDone) {
              finish(undefined)
            }
          },
          () => {
            stage2Done = true
            if (!settled && lrcDone && netEaseDone) finish(undefined)
          },
        )
      }

      const startNetEase = () => {
        if (settled || netEaseStarted) return
        netEaseStarted = true
        clearHedgeTimer()
        void fetchFromNetEase(jaSong, netEaseSignal).then(
          (raw) => {
            netEaseDone = true
            if (settled) return
            const lyrics = raw ? japaneseGlyphs(raw) || undefined : undefined
            if (lyrics) {
              finish(lyrics)
            } else if (lrcDone) {
              if (!stage2Started) {
                startStage2()
              } else if (stage2Done) {
                finish(undefined)
              }
            }
          },
          () => {
            netEaseDone = true
            if (settled) return
            if (lrcDone) {
              if (!stage2Started) {
                startStage2()
              } else if (stage2Done) {
                finish(undefined)
              }
            }
          },
        )
      }

      const onLrcMiss = () => {
        lrcDone = true
        if (settled) return
        if (!netEaseStarted) {
          startNetEase()
          // Give a fast Stage 1 NetEase hit a brief head start before fetching default-locale embed;
          // if Stage 1 NetEase misses sooner, its handler launches Stage 2 immediately.
          stage2Timer = setTimeout(startStage2, STAGE2_HEDGE_MS)
        } else {
          // Stage 1 NetEase was already running via the hedge timer; start Stage 2 immediately.
          startStage2()
        }
      }

      parentSignal?.addEventListener('abort', onParentAbort, { once: true })
      hedgeTimer = setTimeout(startNetEase, NETEASE_HEDGE_MS)

      void fetchFromLrcLib(jaSong, lrcSignal).then(
        (raw) => {
          if (settled) return
          const lyrics = raw ? japaneseGlyphs(raw) || undefined : undefined
          if (lyrics) {
            lrcDone = true
            finish(lyrics)
          } else {
            onLrcMiss()
          }
        },
        () => {
          if (settled) return
          onLrcMiss()
        },
      )
    })
  } finally {
    clearHedgeTimer()
    clearStage2Timer()
    if (onParentAbort) parentSignal?.removeEventListener('abort', onParentAbort)
    if (!lrcController.signal.aborted) lrcController.abort()
    if (!netEaseController.signal.aborted) netEaseController.abort()
    if (!stage2Controller.signal.aborted) stage2Controller.abort()
  }
}

async function lyricsResponse(url: string, kind: string, id: string, signal?: AbortSignal): Promise<Response> {
  if (kind !== 'track') return spotifyErrorResponse('Only songs have lyrics', 'lyrics_unsupported', 400)
  if (signal?.aborted) return Response.json({}, { headers: { 'Cache-Control': 'no-store' } })

  type Loaded = { value: SpotifyCacheResult; cache: boolean; ttlMs?: number }
  const aborted: Loaded = {
    value: { ok: false, buildResponse: () => Response.json({}, { headers: { 'Cache-Control': 'no-store' } }) },
    cache: false,
  }
  const found = (lyrics: string): Loaded => ({ value: { ok: true, body: { lyrics }, cacheControl: CACHED }, cache: true, ttlMs: HIT_TTL_MS })
  const missed: Loaded = { value: { ok: true, body: {}, cacheControl: MISS }, cache: true, ttlMs: MISS_TTL_MS }

  let result: SpotifyCacheResult
  try {
    result = await spotifyCache.getOrFetch(
      `lyrics:${id}`,
      async (upstreamSignal): Promise<Loaded> => {
        if (upstreamSignal.aborted) return aborted

        const deadlineController = new AbortController()
        const deadlineTimer = setTimeout(
          () => deadlineController.abort(new DOMException('Lyrics lookup timed out', 'TimeoutError')),
          LYRICS_BUDGET_MS,
        )
        const budgetSignal = AbortSignal.any([upstreamSignal, deadlineController.signal])

        try {
          const jaMeta = await fetchTrackMeta(id, 'ja', budgetSignal)
          if (budgetSignal.aborted) return aborted

          const jaName = jaMeta?.title ? { title: jaMeta.title, artist: jaMeta.artists[0] } : undefined
          if (jaName) {
            const runStage2 = async (stage2Signal: AbortSignal): Promise<string | undefined> => {
              const defaultMeta = await fetchTrackMeta(id, undefined, stage2Signal)
              if (stage2Signal.aborted) return undefined

              const defaultName = defaultMeta?.title ? { title: defaultMeta.title, artist: defaultMeta.artists[0] } : undefined
              if (!defaultName) return undefined

              const sameAsJa =
                defaultName.title === jaName.title &&
                defaultName.artist === jaName.artist &&
                (jaMeta?.durationSec !== undefined || defaultMeta?.durationSec === undefined)
              if (sameAsJa) return undefined

              const defaultFound = await fetchLyricsWithHedge(
                {
                  names: [defaultName],
                  matchNames: [defaultName, jaName],
                  durationSec: defaultMeta?.durationSec ?? jaMeta?.durationSec,
                },
                stage2Signal,
              )
              if (stage2Signal.aborted) return undefined
              return defaultFound ? japaneseGlyphs(defaultFound) || undefined : undefined
            }

            const stagedLyrics = await fetchStagedLyrics(
              { names: [jaName], durationSec: jaMeta?.durationSec },
              runStage2,
              budgetSignal,
            )
            if (budgetSignal.aborted) return aborted
            return stagedLyrics ? found(stagedLyrics) : missed
          }

          const defaultMeta = await fetchTrackMeta(id, undefined, budgetSignal)
          if (budgetSignal.aborted) return aborted

          const defaultName = defaultMeta?.title ? { title: defaultMeta.title, artist: defaultMeta.artists[0] } : undefined
          if (defaultName) {
            const defaultFound = await fetchLyricsWithHedge(
              { names: [defaultName], durationSec: defaultMeta?.durationSec },
              budgetSignal,
            )
            if (budgetSignal.aborted) return aborted
            const defaultLyrics = defaultFound && japaneseGlyphs(defaultFound)
            return defaultLyrics ? found(defaultLyrics) : missed
          }

          const oembed = await fetchOEmbed(url, budgetSignal)
          if (budgetSignal.aborted) return aborted
          if (!oembed.ok) return { value: { ok: false, buildResponse: () => oembedErrorResponse(oembed) }, cache: false }
          const title = typeof oembed.data.title === 'string' ? oembed.data.title : undefined
          if (!title) return missed
          const oembedFound = await fetchLyricsWithHedge({ names: [{ title, artist: undefined }] }, budgetSignal)
          if (budgetSignal.aborted) return aborted
          const oembedLyrics = oembedFound && japaneseGlyphs(oembedFound)
          return oembedLyrics ? found(oembedLyrics) : missed
        } finally {
          clearTimeout(deadlineTimer)
        }
      },
      { signal },
    )
  } catch {
    return Response.json({}, { headers: { 'Cache-Control': 'no-store' } })
  }

  if (!result.ok) return result.buildResponse()
  return Response.json(result.body, { headers: { 'Cache-Control': result.cacheControl } })
}

export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams
  if (hasUnexpectedParams(params, ALLOWED_PARAMS)) {
    return Response.json({ error: 'Unexpected query parameters' }, { status: 400 })
  }
  const lyricsParam = params.get('lyrics')
  if (lyricsParam !== null && lyricsParam !== '1') {
    return Response.json({ error: 'Invalid lyrics parameter' }, { status: 400 })
  }

  const url = params.get('url') ?? ''
  const match = ALLOWED.exec(url)
  if (!match) return spotifyErrorResponse('Not a Spotify link', 'invalid_link', 400)
  const [, kind = '', id = ''] = match

  const limited = await checkRateLimit(request, SPOTIFY_LIMIT)
  if (limited) return limited

  if (lyricsParam === '1') return lyricsResponse(url, kind, id, request.signal)

  if (request.signal.aborted) return Response.json({}, { headers: { 'Cache-Control': 'no-store' } })
  let result: SpotifyCacheResult
  try {
    result = await spotifyCache.getOrFetch(
      `meta:${kind}:${id}`,
      async (upstreamSignal) => {
        const [oembed, meta] = await Promise.all([
          fetchOEmbed(url, upstreamSignal),
          kind === 'track' ? fetchTrackMeta(id, 'ja', upstreamSignal) : Promise.resolve(undefined),
        ])
        if (upstreamSignal.aborted) {
          return {
            value: { ok: false, buildResponse: () => Response.json({}, { headers: { 'Cache-Control': 'no-store' } }) },
            cache: false,
          }
        }
        if (!oembed.ok) {
          return { value: { ok: false, buildResponse: () => oembedErrorResponse(oembed) }, cache: false }
        }
        const { title, thumbnail_url } = oembed.data
        if (typeof title !== 'string' || !title) {
          return {
            value: {
              ok: false,
              buildResponse: () => spotifyErrorResponse('Could not read Spotify details', 'parse_failed', 502),
            },
            cache: false,
          }
        }
        const body: { title: string; thumbnail?: string; artist?: string } = {
          title,
          thumbnail: typeof thumbnail_url === 'string' ? thumbnail_url : undefined,
        }

        if (meta) {
          if (meta.title) body.title = meta.title
          if (!body.thumbnail && meta.thumbnail) body.thumbnail = meta.thumbnail
          if (meta.artists.length) body.artist = meta.artists.join(', ')
        }

        if (kind === 'track' && !meta) return { value: { ok: true, body, cacheControl: MISS }, cache: false }
        return { value: { ok: true, body, cacheControl: CACHED }, cache: true, ttlMs: HIT_TTL_MS }
      },
      { signal: request.signal },
    )
  } catch {
    return Response.json({}, { headers: { 'Cache-Control': 'no-store' } })
  }

  if (!result.ok) return result.buildResponse()
  return Response.json(result.body, { headers: { 'Cache-Control': result.cacheControl } })
}
