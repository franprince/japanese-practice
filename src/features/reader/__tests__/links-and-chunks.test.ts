import { afterEach, describe, expect, it } from 'bun:test'
import { classifySpotifyInput, fetchSpotifyInfo, fetchSpotifyLyrics, parseLrc, parseSpotifyLink, resetSpotifyCacheForTests, SpotifyError } from '../lib/spotify'
import { chunk } from '../lib/translate'
import { vi } from './vi'

afterEach(() => {
  vi.unstubAllGlobals()
  resetSpotifyCacheForTests()
})

describe('parseSpotifyLink', () => {
  const canonical = { kind: 'track', url: 'https://open.spotify.com/track/2hoKhipu6bG2FpYDXLUk7v' }
  it('normalizes shared links and URIs', () => {
    expect(parseSpotifyLink('https://open.spotify.com/track/2hoKhipu6bG2FpYDXLUk7v?si=fe8d9461283941a8')).toEqual(canonical)
    expect(parseSpotifyLink('  https://open.spotify.com/intl-ja/track/2hoKhipu6bG2FpYDXLUk7v ')).toEqual(canonical)
    expect(parseSpotifyLink('spotify:track:2hoKhipu6bG2FpYDXLUk7v')).toEqual(canonical)
    expect(parseSpotifyLink('https://open.spotify.com/album/2hoKhipu6bG2FpYDXLUk7v')?.kind).toBe('album')
  })
  it('ignores anything that is not just a Spotify link', () => {
    expect(parseSpotifyLink('listen: https://open.spotify.com/track/2hoKhipu6bG2FpYDXLUk7v')).toBeUndefined()
    expect(parseSpotifyLink('https://evil.example/track/2hoKhipu6bG2FpYDXLUk7v')).toBeUndefined()
    expect(parseSpotifyLink('https://open.spotify.com/track/short')).toBeUndefined()
    expect(parseSpotifyLink('花鬘')).toBeUndefined()
  })
})

describe('classifySpotifyInput', () => {
  const canonical = { kind: 'track', url: 'https://open.spotify.com/track/2hoKhipu6bG2FpYDXLUk7v' }

  it('returns valid with canonical link for valid Spotify URLs and URIs', () => {
    expect(classifySpotifyInput('https://open.spotify.com/track/2hoKhipu6bG2FpYDXLUk7v?si=abc')).toEqual({
      status: 'valid',
      link: canonical,
    })
    expect(classifySpotifyInput('  spotify:track:2hoKhipu6bG2FpYDXLUk7v  ')).toEqual({
      status: 'valid',
      link: canonical,
    })
  })

  it('accepts links without a scheme or with www., intl segments and query strings', () => {
    for (const text of [
      'open.spotify.com/track/2hoKhipu6bG2FpYDXLUk7v',
      'www.open.spotify.com/track/2hoKhipu6bG2FpYDXLUk7v',
      'https://www.open.spotify.com/track/2hoKhipu6bG2FpYDXLUk7v',
      'open.spotify.com/intl-ja/track/2hoKhipu6bG2FpYDXLUk7v',
      'open.spotify.com/track/2hoKhipu6bG2FpYDXLUk7v?si=fe8d9461283941a8',
      'http://open.spotify.com/intl-es/track/2hoKhipu6bG2FpYDXLUk7v?si=abc&context=x',
    ]) {
      expect(classifySpotifyInput(text)).toEqual({ status: 'valid', link: canonical })
    }
  })

  it('classifies shortened spotify.link and spoti.fi URLs', () => {
    expect(classifySpotifyInput('https://spotify.link/abc123XYZ')).toEqual({ status: 'shortened' })
    expect(classifySpotifyInput('http://spoti.fi/3abcXYZ')).toEqual({ status: 'shortened' })
    expect(classifySpotifyInput('spotify.link/abc123')).toEqual({ status: 'shortened' })
    expect(classifySpotifyInput('spoti.fi/abc123')).toEqual({ status: 'shortened' })
  })

  it('classifies malformed open.spotify.com URLs and spotify: URIs', () => {
    expect(classifySpotifyInput('https://open.spotify.com/track/notavalidtrackid999')).toEqual({ status: 'malformed' })
    expect(classifySpotifyInput('https://open.spotify.com/track/short')).toEqual({ status: 'malformed' })
    expect(classifySpotifyInput('https://open.spotify.com/')).toEqual({ status: 'malformed' })
    expect(classifySpotifyInput('open.spotify.com/track/short')).toEqual({ status: 'malformed' })
    expect(classifySpotifyInput('www.open.spotify.com/track/short')).toEqual({ status: 'malformed' })
    expect(classifySpotifyInput('spotify:track:short')).toEqual({ status: 'malformed' })
    expect(classifySpotifyInput('spotify:invalid')).toEqual({ status: 'malformed' })
  })

  it('returns none for empty text, normal queries, sentences, and non-Spotify links', () => {
    expect(classifySpotifyInput('')).toEqual({ status: 'none' })
    expect(classifySpotifyInput('   ')).toEqual({ status: 'none' })
    expect(classifySpotifyInput('spotify')).toEqual({ status: 'none' })
    expect(classifySpotifyInput('quiero recordar')).toEqual({ status: 'none' })
    expect(classifySpotifyInput('花鬘')).toEqual({ status: 'none' })
    expect(classifySpotifyInput('listen: https://open.spotify.com/track/2hoKhipu6bG2FpYDXLUk7v')).toEqual({ status: 'none' })
    expect(classifySpotifyInput('https://evil.example/track/2hoKhipu6bG2FpYDXLUk7v')).toEqual({ status: 'none' })
    expect(classifySpotifyInput('xopen.spotify.com/track/2hoKhipu6bG2FpYDXLUk7v')).toEqual({ status: 'none' })
    expect(classifySpotifyInput('open.spotify.com.evil.example/track/2hoKhipu6bG2FpYDXLUk7v')).toEqual({ status: 'none' })
  })
})

describe('parseLrc', () => {
  it('strips timestamps and credit headers and inserts stanza breaks on long pauses', () => {
    const raw = [
      '[00:00.00] 作词 : 植田真梨恵',
      '[00:01.00]作詞：植田真梨恵',
      '[00:02.00]作曲：植田真梨恵',
      '[00:09.95]手放した 花びらが',
      '[00:19.51]音も無く 流れてく',
      '[00:49.29]そっと愛をしって',
      '[01:08.96]遠くなる あの日には もう',
    ].join('\n')

    expect(parseLrc(raw)).toBe(
      ['手放した 花びらが', '音も無く 流れてく', '', 'そっと愛をしって', '', '遠くなる あの日には もう'].join('\n'),
    )
  })

  it('preserves explicit blank lines from synced lyrics', () => {
    const raw = ['[00:05.00]一行目', '[00:08.00]', '[00:11.00]二行目'].join('\n')
    expect(parseLrc(raw)).toBe('一行目\n\n二行目')
  })

  it('drops LRC header tags, so the credits after them are still stripped', () => {
    const raw = ['[ti:花鬘]', '[ar:植田真梨恵]', '[offset:+200]', '[00:01.00]作词 : 植田真梨恵', '[00:09.95]手放した 花びらが'].join('\n')
    expect(parseLrc(raw)).toBe('手放した 花びらが')
  })

  it("drops NetEase's JSON credit rows and enhanced-LRC word timings", () => {
    const raw = ['{"t":0,"c":[{"tx":"作词: "},{"tx":"植田真梨恵"}]}', '[00:09.95]<00:09.95>手放した <00:11.00>花びらが'].join('\n')
    expect(parseLrc(raw)).toBe('手放した 花びらが')
  })

  it('strips any leading `label : name` credits, in Chinese or English too, but keeps lyrics with colons later', () => {
    const raw = [
      '[00:00.00] 制作人 : Ayase',
      '[00:00.50] 作詞 : Ayase',
      '[00:01.00] Produced by: Ayase',
      '[00:02.00] 沈むように溶けてゆくように',
      '[00:05.00] 理由：君がいたから',
    ].join('\n')
    expect(parseLrc(raw)).toBe('沈むように溶けてゆくように\n理由：君がいたから')
  })

  it('keeps a first lyric line that has a colon after kana', () => {
    expect(parseLrc('[00:01.00]ねえ：聞いて')).toBe('ねえ：聞いて')
  })

  it('repeats a line stamped for several moments, in time order', () => {
    const raw = ['[00:01.00][00:07.00]サビ', '[00:04.00]一番', '[00:10.00]二番'].join('\n')
    expect(parseLrc(raw)).toBe('サビ\n一番\nサビ\n二番')
  })
})

describe('fetchSpotifyInfo', () => {
  const link = { kind: 'track', url: 'https://open.spotify.com/track/2hoKhipu6bG2FpYDXLUk7v' }

  it('reads track title and artist from /api/reader/spotify', async () => {
    const fetch = vi.fn().mockResolvedValue(
      Response.json({ title: '花鬘', artist: '植田真梨恵', thumbnail: 'https://i.scdn.co/x' }),
    )
    vi.stubGlobal('fetch', fetch)
    expect(await fetchSpotifyInfo(link)).toEqual({ title: '花鬘', artist: '植田真梨恵', thumbnail: 'https://i.scdn.co/x' })
    expect(fetch.mock.calls[0]![0]).toBe(`/api/reader/spotify?url=${encodeURIComponent(link.url)}`)
  })

  it("asks Spotify directly when our function isn't there", async () => {
    const fetch = vi.fn().mockImplementation((input: string) =>
      Promise.resolve(
        input.startsWith('/api/')
          ? new Response('<html></html>', { status: 404, headers: { 'content-type': 'text/html' } })
          : Response.json({ title: '花鬘', thumbnail_url: 'https://i.scdn.co/x' }),
      ),
    )
    vi.stubGlobal('fetch', fetch)
    expect(await fetchSpotifyInfo(link)).toEqual({ title: '花鬘', thumbnail: 'https://i.scdn.co/x' })
    expect(fetch.mock.calls[1]![0]).toStartWith('https://open.spotify.com/oembed?url=')
  })

  it("reports our function's error with typed SpotifyError code instead of retrying Spotify directly", async () => {
    const fetch = vi.fn().mockResolvedValue(
      Response.json({ error: 'Spotify answered 500', code: 'load_failed' }, { status: 502 }),
    )
    vi.stubGlobal('fetch', fetch)
    await expect(fetchSpotifyInfo(link)).rejects.toMatchObject({
      name: 'SpotifyError',
      code: 'load_failed',
      message: 'Spotify answered 500',
    })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('caches successful metadata lookups in memory and sessionStorage without caching errors', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ error: 'Temporary error' }, { status: 502 }))
      .mockResolvedValueOnce(Response.json({ title: '花鬘', artist: '植田真梨恵', thumbnail: 'https://i.scdn.co/x' }))
    vi.stubGlobal('fetch', fetch)

    await expect(fetchSpotifyInfo(link)).rejects.toThrow('Temporary error')
    const first = await fetchSpotifyInfo(link)
    const second = await fetchSpotifyInfo(link)
    expect(first).toEqual({ title: '花鬘', artist: '植田真梨恵', thumbnail: 'https://i.scdn.co/x' })
    expect(second).toEqual(first)
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(sessionStorage.getItem('reader-cache-spotify-info')).toContain('花鬘')
  })

  it('retries track metadata without an artist after the short miss lifetime', async () => {
    let now = 1_000_000
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => now)
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ title: 'Kakazura', thumbnail: 'https://i.scdn.co/x' }))
      .mockResolvedValueOnce(Response.json({ title: '花鬘', artist: '植田真梨恵', thumbnail: 'https://i.scdn.co/x' }))
    vi.stubGlobal('fetch', fetch)
    try {
      expect(await fetchSpotifyInfo(link)).toEqual({ title: 'Kakazura', thumbnail: 'https://i.scdn.co/x' })
      now += 11 * 60_000
      expect(await fetchSpotifyInfo(link)).toEqual({ title: '花鬘', artist: '植田真梨恵', thumbnail: 'https://i.scdn.co/x' })
      now += 11 * 60_000
      expect(await fetchSpotifyInfo(link)).toEqual({ title: '花鬘', artist: '植田真梨恵', thumbnail: 'https://i.scdn.co/x' })
      expect(fetch).toHaveBeenCalledTimes(2)
    } finally {
      clock.mockRestore()
    }
  })

  it('maps HTTP 429 and 404 responses to typed SpotifyError codes', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ error: 'Too many requests' }, { status: 429 })))
    const rateLimited = await fetchSpotifyInfo(link).catch((err) => err)
    expect(rateLimited).toBeInstanceOf(SpotifyError)
    expect(rateLimited.code).toBe('rate_limited')

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({}, { status: 404 })))
    const notFound = await fetchSpotifyInfo(link).catch((err) => err)
    expect(notFound).toBeInstanceOf(SpotifyError)
    expect(notFound.code).toBe('not_found')
  })
})

describe('fetchSpotifyLyrics', () => {
  const link = { kind: 'track', url: 'https://open.spotify.com/track/2hoKhipu6bG2FpYDXLUk7v' }

  it('asks our function for the lyrics', async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ lyrics: '手放した 花びらが\n' }))
    vi.stubGlobal('fetch', fetch)
    expect(await fetchSpotifyLyrics(link)).toBe('手放した 花びらが')
    expect(fetch.mock.calls[0]![0]).toBe(`/api/reader/spotify?url=${encodeURIComponent(link.url)}&lyrics=1`)
  })

  it('returns undefined when no source has them', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({})))
    expect(await fetchSpotifyLyrics(link)).toBeUndefined()
  })

  it('fails clearly with lyrics_unavailable without our function', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html></html>', { headers: { 'content-type': 'text/html' } })))
    const err = await fetchSpotifyLyrics(link).catch((e) => e)
    expect(err).toBeInstanceOf(SpotifyError)
    expect(err.code).toBe('lyrics_unavailable')
    expect(err.message).toBe('Lyrics are not available on this site')
  })

  it('preserves server error code or falls back to lyrics_failed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(Response.json({ error: 'Only songs have lyrics', code: 'lyrics_unsupported' }, { status: 400 })),
    )
    await expect(fetchSpotifyLyrics(link)).rejects.toMatchObject({
      name: 'SpotifyError',
      code: 'lyrics_unsupported',
    })

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ error: 'Boom' }, { status: 500 })))
    await expect(fetchSpotifyLyrics(link)).rejects.toMatchObject({
      name: 'SpotifyError',
      code: 'lyrics_failed',
    })
  })

  it('caches lyrics hits and misses across repeat calls without caching errors', async () => {
    const missLink = { kind: 'track', url: 'https://open.spotify.com/track/3dPtXHP0oXQ4HCWHsOA9js' }
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ lyrics: '手放した 花びらが' }))
      .mockResolvedValueOnce(Response.json({}))
    vi.stubGlobal('fetch', fetch)

    expect(await fetchSpotifyLyrics(link)).toBe('手放した 花びらが')
    expect(await fetchSpotifyLyrics(link)).toBe('手放した 花びらが')
    expect(await fetchSpotifyLyrics(missLink)).toBeUndefined()
    expect(await fetchSpotifyLyrics(missLink)).toBeUndefined()
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('shows an incomplete miss as no lyrics without caching it', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ incomplete: true }, { headers: { 'Cache-Control': 'no-store' } }))
      .mockResolvedValueOnce(Response.json({ lyrics: '手放した 花びらが' }))
    vi.stubGlobal('fetch', fetch)

    expect(await fetchSpotifyLyrics(link)).toBeUndefined()
    expect(await fetchSpotifyLyrics(link)).toBe('手放した 花びらが')
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})

describe('chunk', () => {
  const bytes = (s: string) => new TextEncoder().encode(s).length
  it('keeps short text whole', () => {
    expect(chunk('花鬘')).toEqual(['花鬘'])
    expect(chunk('   ')).toEqual([])
  })
  it('splits long text at sentence ends, under the byte limit, without losing text', () => {
    const text = '私は昨日、図書館で日本語の本を読んでいました。'.repeat(20)
    const parts = chunk(text)
    expect(parts.length).toBeGreaterThan(1)
    expect(Math.max(...parts.map(bytes))).toBeLessThanOrEqual(500)
    expect(parts.join('')).toBe(text)
    expect(parts.every((p) => p.endsWith('。'))).toBe(true)
  })
  it('splits text with no punctuation anywhere', () => {
    const text = 'あ'.repeat(400)
    expect(chunk(text).join('')).toBe(text)
    expect(Math.max(...chunk(text).map(bytes))).toBeLessThanOrEqual(500)
  })
})
