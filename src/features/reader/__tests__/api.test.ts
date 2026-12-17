// The Vercel functions, with Spotify and DeepL replaced by fake responses.
import { afterEach, describe, expect, it} from 'bun:test'
import { vi } from './vi'
import { createOriginCache, resetOriginCaches } from '../../../../app/api/reader/cache'
import { fetchDeepL } from '../../../../app/api/reader/deepl'
import { GET as languages } from '../../../../app/api/reader/languages/route'
import { GET as locale } from '../../../../app/api/reader/locale/route'
import { resetRateLimiters } from '../../../../app/api/reader/rateLimit'
import { GET as spotify } from '../../../../app/api/reader/spotify/route'
import { createTrackMetaCache, trackMetaCache } from '../../../../app/api/reader/spotify/trackMetaCache'
import { GET as translate } from '../../../../app/api/reader/translate/route'

const call = (handler: (r: Request) => Promise<Response>, path: string, headers?: HeadersInit) =>
  handler(new Request(`https://site.example${path}`, { headers })).then(async (r) => ({ status: r.status, body: await r.json() }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  resetRateLimiters()
  resetOriginCaches()
})

describe('api/translate', () => {
  it('does not call DeepL or skip the rate limit for a request the client already aborted', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    const fetch = vi.fn().mockResolvedValue(Response.json({ translations: [{ text: 'Cat' }] }))
    vi.stubGlobal('fetch', fetch)
    const controller = new AbortController()
    controller.abort()
    const res = await translate(new Request('https://site.example/api/translate?text=猫', { signal: controller.signal }))
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('needs the DEEPL_API_KEY variable', async () => {
    vi.stubEnv('DEEPL_API_KEY', '')
    expect((await call(translate, '/api/translate?text=花鬘')).status).toBe(501)
  })

  it('sends free-plan keys to api-free.deepl.com and returns the text', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    const fetch = vi.fn().mockResolvedValue(Response.json({ translations: [{ text: 'Flower garland' }] }))
    vi.stubGlobal('fetch', fetch)
    expect(await call(translate, '/api/translate?text=花鬘')).toEqual({ status: 200, body: { text: 'Flower garland' } })
    const [url, init] = fetch.mock.calls[0]!
    expect(url).toBe('https://api-free.deepl.com/v2/translate')
    expect(init.headers.Authorization).toBe('DeepL-Auth-Key key:fx')
    expect(JSON.parse(init.body)).toEqual({
      text: ['花鬘'], source_lang: 'JA', target_lang: 'EN-US',
      split_sentences: 'nonewlines', preserve_formatting: true,
    })
  })

  it('keeps lyrics in one text and does not split sentences at lyric line breaks', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    const source = '昨日、猫を見た。\nとても可愛かった。'
    const fetch = vi.fn().mockResolvedValue(Response.json({
      translations: [{ text: 'Yesterday I saw a cat.\nIt was very cute.' }],
    }))
    vi.stubGlobal('fetch', fetch)
    const response = await call(translate, `/api/translate?text=${encodeURIComponent(source)}`)
    expect(response.body).toEqual({ text: 'Yesterday I saw a cat.\nIt was very cute.' })
    expect(JSON.parse(fetch.mock.calls[0]![1].body)).toMatchObject({
      text: [source], split_sentences: 'nonewlines', preserve_formatting: true,
    })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('translates into the requested language', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    const fetch = vi.fn().mockResolvedValue(Response.json({ translations: [{ text: 'Guirnalda de flores' }] }))
    vi.stubGlobal('fetch', fetch)
    expect((await call(translate, '/api/translate?text=花鬘&to=es')).body).toEqual({ text: 'Guirnalda de flores' })
    expect(JSON.parse(fetch.mock.calls[0]![1].body).target_lang).toBe('ES')
  })

  it('keeps plain passage context and groups added target line breaks', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    const source = 'そこに行けば どんな夢も\nかなうというよ'
    const fetch = vi.fn().mockResolvedValue(Response.json({ translations: [{
      text: 'Si vas allí,\ncualquier sueño\nse hará realidad.',
    }] }))
    vi.stubGlobal('fetch', fetch)
    expect((await call(translate, `/api/translate?text=${encodeURIComponent(source)}&to=ES&format=lines`)).body)
      .toEqual({
        text: 'Si vas allí,\ncualquier sueño\nse hará realidad.',
        groups: [{ start: 0, end: 1, text: 'Si vas allí,\ncualquier sueño\nse hará realidad.' }],
      })
    expect(JSON.parse(fetch.mock.calls[0]![1].body)).toEqual({
      text: [source],
      source_lang: 'JA', target_lang: 'ES', split_sentences: 'nonewlines', preserve_formatting: true,
    })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('retains blank edge lines in structured chunk indices', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ translations: [{
      text: 'Cat',
    }] })))
    expect((await call(translate, '/api/translate?text=%0A猫%0A&format=lines')).body.groups)
      .toEqual([{ start: 0, end: 0, text: '' }, { start: 1, end: 1, text: 'Cat' },
        { start: 2, end: 2, text: '' }])
  })

  it('sends multi-stanza lyrics as separate DeepL text items so one stanza cannot collapse alignment for the rest', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    const source = '生ぬるい空調 汗ばんだワイシャツ\n取り出したハンカチ ちらつく諍い\n\n七転び八起き\n生き様を見せろ\nねばりつくような 真夏のせいだ honey'
    const fetch = vi.fn().mockResolvedValue(Response.json({
      translations: [
        { text: 'Lukewarm air conditioning, sweaty shirt\nPulled-out handkerchief, flickering quarrel' },
        { text: 'Seven times down, eight times up\nShow how you live, sticky midsummer honey' },
      ],
    }))
    vi.stubGlobal('fetch', fetch)
    const response = await call(translate, `/api/translate?text=${encodeURIComponent(source)}&to=EN-US&format=lines`)
    expect(response.status).toBe(200)
    expect(JSON.parse(fetch.mock.calls[0]![1].body)).toEqual({
      text: [
        '生ぬるい空調 汗ばんだワイシャツ\n取り出したハンカチ ちらつく諍い',
        '七転び八起き\n生き様を見せろ\nねばりつくような 真夏のせいだ honey',
      ],
      source_lang: 'JA',
      target_lang: 'EN-US',
      split_sentences: 'nonewlines',
      preserve_formatting: true,
    })
    expect(response.body.groups).toEqual([
      { start: 0, end: 0, text: 'Lukewarm air conditioning, sweaty shirt' },
      { start: 1, end: 1, text: 'Pulled-out handkerchief, flickering quarrel' },
      { start: 2, end: 2, text: '' },
      { start: 3, end: 4, text: 'Seven times down, eight times up' },
      { start: 5, end: 5, text: 'Show how you live, sticky midsummer honey' },
    ])
  })

  it('returns a provider error instead of accepting empty translation output', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ translations: [{ text: '  \n' }] })))
    expect(await call(translate, '/api/translate?text=猫&format=lines'))
      .toEqual({
        status: 502,
        body: { error: 'No translation was returned. Please try again.', code: 'empty_response', retryable: true },
      })
  })

  it('rejects unknown or Japanese targets', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    for (const to of ['JA', 'english', 'E', 'ZH-HANS-X']) {
      expect((await call(translate, `/api/translate?text=花鬘&to=${to}`)).status).toBe(400)
    }
    expect(fetch).not.toHaveBeenCalled()
  })

  it('uses api.deepl.com for paid keys', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key')
    const fetch = vi.fn().mockResolvedValue(Response.json({ translations: [{ text: 'x' }] }))
    vi.stubGlobal('fetch', fetch)
    await call(translate, '/api/translate?text=猫')
    expect(fetch.mock.calls[0]![0]).toBe('https://api.deepl.com/v2/translate')
  })

  it('only takes short Japanese text', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    for (const text of ['hello', 'あ'.repeat(1001), ' ']) {
      expect((await call(translate, `/api/translate?text=${encodeURIComponent(text)}`)).status).toBe(400)
    }
    expect(fetch).not.toHaveBeenCalled()
  })

  it('maps DeepL status codes to plain-language messages and typed error codes', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 456 })))
    expect(await call(translate, '/api/translate?text=花鬘')).toEqual({
      status: 502,
      body: { error: 'The monthly translation limit has been reached.', code: 'quota_exceeded', retryable: false },
    })

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 429 })))
    expect(await call(translate, '/api/translate?text=花鬘')).toEqual({
      status: 429,
      body: { error: 'Too many translation requests right now. Please try again in a moment.', code: 'rate_limited', retryable: true },
    })

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 403 })))
    const authRes = await call(translate, '/api/translate?text=花鬘')
    expect(authRes).toEqual({
      status: 502,
      body: { error: 'Automatic translation is temporarily unavailable.', code: 'auth_failed', retryable: false },
    })
    expect(authRes.body.error).not.toMatch(/API key|403/i)

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 503 })))
    expect(await call(translate, '/api/translate?text=花鬘')).toEqual({
      status: 502,
      body: { error: 'The translation service returned an error. Please try again.', code: 'upstream_error', retryable: true },
    })
  })

  it('gives up on DeepL after a few seconds', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    const fetch = vi.fn().mockRejectedValue(new DOMException('The operation timed out.', 'TimeoutError'))
    vi.stubGlobal('fetch', fetch)
    expect(await call(translate, '/api/translate?text=花鬘')).toEqual({
      status: 504,
      body: { error: 'Translation timed out. Please try again.', code: 'timeout', retryable: true },
    })
    expect(fetch.mock.calls[0]![1].signal).toBeInstanceOf(AbortSignal)
  })

  it('reports an unreachable DeepL', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))
    expect(await call(translate, '/api/translate?text=花鬘')).toEqual({
      status: 502,
      body: { error: 'Could not reach the translation service. Please try again.', code: 'unreachable', retryable: true },
    })
  })

  it('treats a non-JSON DeepL answer as no translation', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>busy</html>')))
    expect(await call(translate, '/api/translate?text=花鬘')).toEqual({
      status: 502,
      body: { error: 'No translation was returned. Please try again.', code: 'empty_response', retryable: true },
    })
  })

  it('rejects unknown, duplicate, or invalid query parameters before calling DeepL', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    for (const path of [
      '/api/translate?text=花鬘&to=EN-US&cb=1',
      '/api/translate?text=花鬘&v=2&v=2',
      '/api/translate?text=花鬘&v=3',
      '/api/translate?text=花鬘&v=',
      '/api/translate?text=花鬘&format=plain',
      '/api/translate?text=花鬘&format=',
      '/api/translate?text=花鬘&to=',
    ]) {
      expect((await call(translate, path)).status).toBe(400)
    }
    expect(fetch).not.toHaveBeenCalled()
  })

  it('accepts known client version parameters (v=2 and v=5 with format=lines)', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    const fetch = vi.fn().mockImplementation(() => Promise.resolve(Response.json({ translations: [{ text: 'Flower garland' }] })))
    vi.stubGlobal('fetch', fetch)
    expect((await call(translate, '/api/translate?text=花鬘&to=EN-US&v=2')).status).toBe(200)
    expect((await call(translate, '/api/translate?text=花鬘&to=EN-US&v=5&format=lines')).status).toBe(200)
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('rejects ASCII-padded payloads while allowing mixed-language Japanese lyrics', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    const fetch = vi.fn().mockResolvedValue(Response.json({ translations: [{ text: 'Baby I love you I like you' }] }))
    vi.stubGlobal('fetch', fetch)

    const padded = 'あm0001' + 'x'.repeat(994)
    expect((await call(translate, `/api/translate?text=${encodeURIComponent(padded)}&to=EN-US`)).status).toBe(400)
    expect((await call(translate, `/api/translate?text=${encodeURIComponent('あ' + 'a'.repeat(99))}&to=EN-US`)).status).toBe(400)
    expect(fetch).not.toHaveBeenCalled()

    const mixedLyrics = "Baby I love you 君が好きだよ\nDon't stop the music 今夜踊ろう"
    expect((await call(translate, `/api/translate?text=${encodeURIComponent(mixedLyrics)}&to=EN-US&v=5&format=lines`)).status).toBe(200)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('throttles burst requests with HTTP 429 and Retry-After, ignoring spoofed X-Forwarded-For', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    const fetch = vi.fn().mockImplementation(() => Promise.resolve(Response.json({ translations: [{ text: 'Cat' }] })))
    vi.stubGlobal('fetch', fetch)

    for (let i = 0; i < 15; i += 1) {
      const res = await translate(new Request(`https://site.example/api/translate?text=猫&to=EN-US&v=2`, {
        headers: { 'x-forwarded-for': `203.0.113.${i + 1}` },
      }))
      expect(res.status).toBe(200)
    }

    const blocked = await translate(new Request('https://site.example/api/translate?text=猫&to=EN-US&v=2', {
      headers: { 'x-forwarded-for': '198.51.100.99' },
    }))
    expect(blocked.status).toBe(429)
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThanOrEqual(1)
    expect(blocked.headers.get('cache-control')).toBe('no-store')
    expect(await blocked.json()).toEqual({
      error: 'Too many requests, please try again later',
      code: 'rate_limited',
    })
    expect(fetch).toHaveBeenCalledTimes(1)

    // A distinct client identified by Vercel's trusted IP header is not blocked by another client's bucket.
    vi.stubEnv('VERCEL', '1')
    const otherClient = await translate(new Request('https://site.example/api/translate?text=猫&to=EN-US&v=2', {
      headers: { 'x-vercel-forwarded-for': '198.51.100.42' },
    }))
    expect(otherClient.status).toBe(200)
  })

  it('enforces the per-IP character budget across large valid Japanese requests', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    const fetch = vi.fn().mockImplementation(() => Promise.resolve(Response.json({ translations: [{ text: 'ok' }] })))
    vi.stubGlobal('fetch', fetch)
    const chunk = 'あ'.repeat(1000)

    for (let i = 0; i < 8; i += 1) {
      const res = await translate(new Request(`https://site.example/api/translate?text=${encodeURIComponent(chunk)}&to=EN-US&v=2`, {
        headers: { 'x-vercel-forwarded-for': '203.0.113.10' },
      }))
      expect(res.status).toBe(200)
    }

    const overBudget = await translate(new Request(`https://site.example/api/translate?text=${encodeURIComponent(chunk)}&to=EN-US&v=2`, {
      headers: { 'x-vercel-forwarded-for': '203.0.113.10' },
    }))
    expect(overBudget.status).toBe(429)
    expect(Number(overBudget.headers.get('retry-after'))).toBeGreaterThanOrEqual(1)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('does not turn an unexpected translate failure into an empty success', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ get translations(): never { throw new Error('boom') } }),
    }))
    await expect(translate(new Request('https://site.example/api/translate?text=猫'))).rejects.toThrow('boom')
  })

  it('composes caller AbortSignal with timeout in fetchDeepL', async () => {
    let capturedSignal: AbortSignal | undefined
    const fetch = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      capturedSignal = init?.signal ?? undefined
      return new Promise<Response>((_, reject) => {
        capturedSignal?.addEventListener('abort', () => reject(capturedSignal?.reason ?? new DOMException('Aborted', 'AbortError')), {
          once: true,
        })
      })
    })
    vi.stubGlobal('fetch', fetch)

    const controller = new AbortController()
    const pending = fetchDeepL('key:fx', '/v2/translate', { method: 'POST', signal: controller.signal })
    expect(capturedSignal).toBeInstanceOf(AbortSignal)
    expect(capturedSignal?.aborted).toBe(false)

    controller.abort()
    expect(capturedSignal?.aborted).toBe(true)
    await expect(pending).rejects.toThrow()
  })

  it('exits early with no-store for pre-aborted /api/translate requests without rate-limit charges or DeepL calls', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    const fetch = vi.fn().mockResolvedValue(Response.json({ translations: [{ text: 'Cat' }] }))
    vi.stubGlobal('fetch', fetch)

    for (let i = 0; i < 16; i += 1) {
      const controller = new AbortController()
      controller.abort()
      const res = await translate(
        new Request('https://site.example/api/translate?text=猫&to=EN-US', {
          headers: { 'x-vercel-forwarded-for': '203.0.113.55' },
          signal: controller.signal,
        }),
      )
      expect(res.headers.get('Cache-Control')).toBe('no-store')
      expect(await res.json()).toEqual({})
    }
    expect(fetch).not.toHaveBeenCalled()

    // Rate-limit bucket was untouched, so a live request from the same IP succeeds.
    const liveRes = await translate(
      new Request('https://site.example/api/translate?text=猫&to=EN-US', {
        headers: { 'x-vercel-forwarded-for': '203.0.113.55' },
      }),
    )
    expect(liveRes.status).toBe(200)
    expect(await liveRes.json()).toEqual({ text: 'Cat' })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('aborts upstream DeepL call and skips cache when the sole /api/translate waiter aborts mid-flight', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    const upstreamSignals: AbortSignal[] = []
    let started!: () => void
    const startedPromise = new Promise<void>((resolve) => {
      started = resolve
    })

    const fetch = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      if (init?.signal) upstreamSignals.push(init.signal)
      if (upstreamSignals.length === 1) {
        started()
        return new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
        })
      }
      return Promise.resolve(Response.json({ translations: [{ text: 'Fresh' }] }))
    })
    vi.stubGlobal('fetch', fetch)

    const controller = new AbortController()
    const abortedPromise = translate(
      new Request('https://site.example/api/translate?text=猫&to=EN-US', { signal: controller.signal }),
    )

    await startedPromise
    expect(upstreamSignals[0]!.aborted).toBe(false)
    controller.abort()

    const abortedRes = await abortedPromise
    expect(abortedRes.headers.get('Cache-Control')).toBe('no-store')
    expect(await abortedRes.json()).toEqual({})
    expect(upstreamSignals[0]!.aborted).toBe(true)

    // Subsequent fresh request must hit DeepL again (aborted load did not populate cache).
    const retryRes = await translate(new Request('https://site.example/api/translate?text=猫&to=EN-US'))
    expect(retryRes.status).toBe(200)
    expect(await retryRes.json()).toEqual({ text: 'Fresh' })
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('keeps shared /api/translate upstream fetch alive and caches result when one of two waiters aborts', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    let upstreamSignal: AbortSignal | undefined
    let releaseDeepL!: () => void
    let started!: () => void
    const startedPromise = new Promise<void>((resolve) => {
      started = resolve
    })
    const gate = new Promise<void>((resolve) => {
      releaseDeepL = resolve
    })

    const fetch = vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
      upstreamSignal = init?.signal ?? undefined
      started()
      await gate
      return Response.json({ translations: [{ text: 'Shared' }] })
    })
    vi.stubGlobal('fetch', fetch)

    const controller = new AbortController()
    const abortedWaiter = translate(
      new Request('https://site.example/api/translate?text=猫&to=EN-US', { signal: controller.signal }),
    )
    const liveWaiter = translate(new Request('https://site.example/api/translate?text=猫&to=EN-US'))

    await startedPromise
    controller.abort()

    const abortedRes = await abortedWaiter
    expect(abortedRes.headers.get('Cache-Control')).toBe('no-store')
    expect(upstreamSignal?.aborted).toBe(false)

    releaseDeepL()
    const liveRes = await liveWaiter
    expect(liveRes.status).toBe(200)
    expect(await liveRes.json()).toEqual({ text: 'Shared' })
    expect(fetch).toHaveBeenCalledTimes(1)

    // Result was populated in OriginCache for subsequent callers.
    const cachedRes = await translate(new Request('https://site.example/api/translate?text=猫&to=EN-US'))
    expect(cachedRes.status).toBe(200)
    expect(await cachedRes.json()).toEqual({ text: 'Shared' })
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})

describe('api/spotify', () => {
  it('returns the oEmbed title', async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ title: '花鬘', thumbnail_url: 'https://i.scdn.co/x' }))
    vi.stubGlobal('fetch', fetch)
    const url = encodeURIComponent('https://open.spotify.com/track/2hoKhipu6bG2FpYDXLUk7v')
    expect(await call(spotify, `/api/spotify?url=${url}`)).toEqual({
      status: 200,
      body: { title: '花鬘', thumbnail: 'https://i.scdn.co/x' },
    })
    expect(fetch.mock.calls[0]![0]).toBe(`https://open.spotify.com/oembed?url=${url}`)
  })

  const embed = (entity: object) =>
    new Response(
      `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { state: { data: { entity } } } } })}</script>`,
    )
  const yoasobi = { title: '夜に駆ける', artists: [{ name: 'YOASOBI' }], duration: 261000 }
  const yoasobiUrl = encodeURIComponent('https://open.spotify.com/track/3dPtXHP0oXQ4HCWHsOA9js')

  /** A fake upstream: the first matching prefix answers, everything else is a 404. */
  const upstream = (routes: Record<string, () => Response | Promise<Response>>) =>
    vi.fn().mockImplementation((input: string) => {
      const hit = Object.keys(routes).find((prefix) => input.startsWith(prefix))
      return Promise.resolve(hit ? routes[hit]!() : new Response('', { status: 404 }))
    })

  it('keeps a track title without its embed details out of the long-lived caches', async () => {
    let embedCalls = 0
    vi.stubGlobal('fetch', upstream({
      'https://open.spotify.com/oembed': () => Response.json({ title: 'Racing into the Night', thumbnail_url: 'https://i.scdn.co/y' }),
      'https://open.spotify.com/embed/track/': () => (++embedCalls === 1 ? new Response('', { status: 500 }) : embed(yoasobi)),
    }))
    const first = await spotify(new Request(`https://site.example/api/spotify?url=${yoasobiUrl}`))
    expect(await first.json()).toEqual({ title: 'Racing into the Night', thumbnail: 'https://i.scdn.co/y' })
    expect(first.headers.get('cache-control')).toBe('public, max-age=600, s-maxage=600')

    const second = await spotify(new Request(`https://site.example/api/spotify?url=${yoasobiUrl}`))
    expect(await second.json()).toEqual({ title: '夜に駆ける', artist: 'YOASOBI', thumbnail: 'https://i.scdn.co/y' })
    expect(second.headers.get('cache-control')).toContain('max-age=86400')
    expect(embedCalls).toBe(2)
  })

  it('adds the artist to a track without looking up lyrics', async () => {
    const fetch = upstream({
      'https://open.spotify.com/oembed': () => Response.json({ title: '夜に駆ける', thumbnail_url: 'https://i.scdn.co/y' }),
      'https://open.spotify.com/embed/track/': () => embed(yoasobi),
    })
    vi.stubGlobal('fetch', fetch)
    expect(await call(spotify, `/api/spotify?url=${yoasobiUrl}`)).toEqual({
      status: 200,
      body: { title: '夜に駆ける', artist: 'YOASOBI', thumbnail: 'https://i.scdn.co/y' },
    })
    expect(fetch.mock.calls.some(([input]) => !String(input).startsWith('https://open.spotify.com/'))).toBe(false)
  })

  it('returns plain lyrics from LRCLIB when asked for them', async () => {
    vi.stubEnv('LRCLIB_API_KEY', '')
    const fetch = upstream({
      'https://open.spotify.com/embed/track/': () => embed(yoasobi),
      'https://lrclib.net/api/get?': () =>
        Response.json({ trackName: '夜に駆ける', artistName: 'YOASOBI', plainLyrics: '沈むように溶けてゆくように\r\n二人だけの空が広がる夜に' }),
    })
    vi.stubGlobal('fetch', fetch)
    const res = await spotify(new Request(`https://site.example/api/spotify?url=${yoasobiUrl}&lyrics=1`))
    expect(await res.json()).toEqual({ lyrics: '沈むように溶けてゆくように\n二人だけの空が広がる夜に' })
    const [, init] = fetch.mock.calls.find(([input]) => String(input).startsWith('https://lrclib.net/api/get'))!
    expect(init.headers['User-Agent']).toBe('nihongo-renshuu (https://www.nihongo-renshuu.app/analyzer)')
    expect(init.headers['Lrclib-App-Id']).toBeTruthy()
    expect(init.headers['Lrclib-Api-Key']).toBeUndefined()
    expect(res.headers.get('cache-control')).toContain('s-maxage=86400')
    expect(fetch.mock.calls.some(([input]) => String(input).startsWith('https://open.spotify.com/oembed'))).toBe(false)
  })

  it('sends the LRCLIB server key instead of the app ID when one is set', async () => {
    vi.stubEnv('LRCLIB_API_KEY', 'secret')
    const fetch = upstream({ 'https://open.spotify.com/embed/track/': () => embed(yoasobi) })
    vi.stubGlobal('fetch', fetch)
    await call(spotify, `/api/spotify?url=${yoasobiUrl}&lyrics=1`)
    const [, init] = fetch.mock.calls.find(([input]) => String(input).startsWith('https://lrclib.net/'))!
    expect(init.headers['Lrclib-Api-Key']).toBe('secret')
    expect(init.headers['Lrclib-App-Id']).toBeUndefined()
  })

  it('ignores LRCLIB search results for other songs and caches the miss only briefly', async () => {
    vi.stubGlobal('fetch', upstream({
      'https://open.spotify.com/embed/track/': () => embed(yoasobi),
      'https://lrclib.net/api/search?': () =>
        Response.json([
          { trackName: '夜に駆ける (Cover)', artistName: 'Someone', plainLyrics: 'wrong' },
          { trackName: '夜に駆ける', artistName: 'Someone Else', plainLyrics: 'also wrong' },
        ]),
    }))
    const res = await spotify(new Request(`https://site.example/api/spotify?url=${yoasobiUrl}&lyrics=1`))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({})
    expect(res.headers.get('cache-control')).toBe('public, max-age=600, s-maxage=600')
  })

  it('takes a LRCLIB search result by the same artist', async () => {
    vi.stubGlobal('fetch', upstream({
      'https://open.spotify.com/embed/track/': () => embed(yoasobi),
      'https://lrclib.net/api/search?': () =>
        Response.json([
          { trackName: '夜に駆ける', artistName: 'Someone Else', plainLyrics: 'wrong' },
          { trackName: '夜に駆ける', artistName: 'YOASOBI', syncedLyrics: '[00:01.00]沈むように' },
        ]),
    }))
    expect(await call(spotify, `/api/spotify?url=${yoasobiUrl}&lyrics=1`)).toEqual({ status: 200, body: { lyrics: '沈むように' } })
  })

  it('falls back to NetEase LRC lyrics when LRCLIB is down', async () => {
    vi.stubGlobal('fetch', upstream({
      'https://open.spotify.com/embed/track/': () => embed({ title: '花鬘', artists: [{ name: '植田真梨恵' }], duration: 279551 }),
      'https://lrclib.net/': () => Promise.reject(new DOMException('timed out', 'TimeoutError')),
      'https://music.163.com/api/search/get': () =>
        Response.json({
          result: {
            songs: [
              { id: 1, name: '花鬘', artists: [{ name: 'Cover Band' }] },
              { id: 1365032009, name: '花鬘', artists: [{ name: '植田真梨恵' }] },
            ],
          },
        }),
      'https://music.163.com/api/song/lyric?id=1365032009': () =>
        Response.json({ lrc: { lyric: '[ar:植田真梨恵]\n[00:01.00]作詞：植田真梨恵\n[00:09.95]手放した 花びらが\n[00:19.51]音も無く 流れてく' } }),
    }))
    const url = encodeURIComponent('https://open.spotify.com/track/2hoKhipu6bG2FpYDXLUk7v')
    expect(await call(spotify, `/api/spotify?url=${url}&lyrics=1`)).toEqual({
      status: 200,
      body: { lyrics: '手放した 花びらが\n音も無く 流れてく' },
    })
  })

  it("matches the artist under Spotify's Japanese name as well as its romanized one", async () => {
    // Spotify names the artist Leo Ieiri by default and 家入レオ with locale=ja; NetEase only knows the latter.
    const fetch = upstream({
      'https://open.spotify.com/embed/track/6KcVn17IwE2D4HqZ70yYUL?locale=ja': () =>
        embed({ title: 'Pain', artists: [{ name: '家入レオ' }], duration: 236000 }),
      'https://open.spotify.com/embed/track/': () => embed({ title: 'Pain', artists: [{ name: 'Leo Ieiri' }], duration: 236000 }),
      'https://music.163.com/api/search/get': () =>
        Response.json({
          result: {
            songs: [
              { id: 1984693780, name: 'Pain', artists: [{ name: '家入レオ' }] },
              { id: 2022415806, name: 'Pain', artists: [{ name: '家入レオ' }] },
            ],
          },
        }),
      // The first copy has no lyrics; the album one does.
      'https://music.163.com/api/song/lyric?id=1984693780': () => Response.json({ lrc: { lyric: '' } }),
      'https://music.163.com/api/song/lyric?id=2022415806': () => Response.json({ lrc: { lyric: '[00:10.00]痛みを抱えて' } }),
    })
    vi.stubGlobal('fetch', fetch)
    const url = encodeURIComponent('https://open.spotify.com/track/6KcVn17IwE2D4HqZ70yYUL')
    expect(await call(spotify, `/api/spotify?url=${url}&lyrics=1`)).toEqual({ status: 200, body: { lyrics: '痛みを抱えて' } })
    const lrclib = fetch.mock.calls.map(([input]) => String(input)).filter((u) => u.startsWith('https://lrclib.net/api/get'))
    expect(lrclib.map((u) => new URL(u).searchParams.get('artist_name'))).toEqual(['家入レオ'])
    const defaultEmbedCalls = fetch.mock.calls.filter(
      ([input]) => String(input) === 'https://open.spotify.com/embed/track/6KcVn17IwE2D4HqZ70yYUL',
    )
    expect(defaultEmbedCalls).toHaveLength(0)
  })

  it('uses the oEmbed title for lyrics when the embed page cannot be read', async () => {
    const fetch = upstream({
      'https://open.spotify.com/oembed': () => Response.json({ title: '夜に駆ける' }),
      'https://lrclib.net/api/search?': () => Response.json([{ trackName: '夜に駆ける', plainLyrics: '沈むように' }]),
    })
    vi.stubGlobal('fetch', fetch)
    expect(await call(spotify, `/api/spotify?url=${yoasobiUrl}&lyrics=1`)).toEqual({ status: 200, body: { lyrics: '沈むように' } })
  })

  it('returns HTTP 502 with parse_failed when Spotify oEmbed returns invalid JSON', async () => {
    vi.stubGlobal('fetch', upstream({
      'https://open.spotify.com/oembed': () => new Response('<html>oops</html>', { status: 200 }),
    }))
    expect(await call(spotify, `/api/spotify?url=${yoasobiUrl}`)).toEqual({
      status: 502,
      body: { error: 'Could not read Spotify details', code: 'parse_failed' },
    })
    expect(await call(spotify, `/api/spotify?url=${yoasobiUrl}&lyrics=1`)).toEqual({
      status: 502,
      body: { error: 'Could not read Spotify details', code: 'parse_failed' },
    })
  })

  it('returns typed error codes for not_found and load_failed Spotify oEmbed responses', async () => {
    vi.stubGlobal('fetch', upstream({
      'https://open.spotify.com/oembed': () => new Response('', { status: 404 }),
    }))
    expect(await call(spotify, `/api/spotify?url=${yoasobiUrl}`)).toEqual({
      status: 404,
      body: { error: 'Spotify has nothing at this link', code: 'not_found' },
    })

    vi.stubGlobal('fetch', upstream({
      'https://open.spotify.com/oembed': () => new Response('', { status: 500 }),
    }))
    expect(await call(spotify, `/api/spotify?url=${yoasobiUrl}`)).toEqual({
      status: 502,
      body: { error: 'Could not load Spotify details', code: 'load_failed' },
    })
  })

  it('only looks up lyrics for songs', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const url = encodeURIComponent('https://open.spotify.com/album/2hoKhipu6bG2FpYDXLUk7v')
    expect(await call(spotify, `/api/spotify?url=${url}&lyrics=1`)).toEqual({
      status: 400,
      body: { error: 'Only songs have lyrics', code: 'lyrics_unsupported' },
    })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('refuses anything but canonical Spotify links', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    for (const url of [
      'https://evil.example/track/2hoKhipu6bG2FpYDXLUk7v',
      'https://open.spotify.com/track/2hoKhipu6bG2FpYDXLUk7v@evil.example',
      'https://open.spotify.com/track/2hoKhipu6bG2FpYDXLUk7v?si=1',
    ]) {
      expect(await call(spotify, `/api/spotify?url=${encodeURIComponent(url)}`)).toEqual({
        status: 400,
        body: { error: 'Not a Spotify link', code: 'invalid_link' },
      })
    }
    expect(fetch).not.toHaveBeenCalled()
  })

  it('rejects unknown query parameters and invalid lyrics values', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    for (const path of [
      `/api/spotify?url=${yoasobiUrl}&cb=1`,
      `/api/spotify?url=${yoasobiUrl}&lyrics=1&cb=1`,
      `/api/spotify?url=${yoasobiUrl}&lyrics=2`,
      `/api/spotify?url=${yoasobiUrl}&lyrics=`,
      `/api/spotify?url=${yoasobiUrl}&url=${yoasobiUrl}`,
    ]) {
      expect((await call(spotify, path)).status).toBe(400)
    }
    expect(fetch).not.toHaveBeenCalled()
  })

  it('throttles burst Spotify requests with HTTP 429 and Retry-After', async () => {
    const fetch = vi.fn().mockImplementation(() =>
      Promise.resolve(Response.json({ title: '夜に駆ける', thumbnail_url: 'https://i.scdn.co/y' })),
    )
    vi.stubGlobal('fetch', fetch)
    for (let i = 0; i < 15; i += 1) {
      const res = await spotify(new Request(`https://site.example/api/spotify?url=${yoasobiUrl}`, {
        headers: { 'x-vercel-forwarded-for': '203.0.113.55' },
      }))
      expect(res.status).toBe(200)
    }
    const blocked = await spotify(new Request(`https://site.example/api/spotify?url=${yoasobiUrl}`, {
      headers: { 'x-vercel-forwarded-for': '203.0.113.55' },
    }))
    expect(blocked.status).toBe(429)
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThanOrEqual(1)
    expect(await blocked.json()).toEqual({
      error: 'Too many requests, please try again later',
      code: 'rate_limited',
    })
  })

  it('fetches oEmbed and Japanese track metadata concurrently within one RTT', async () => {
    const delay = (ms: number, res: Response) => new Promise<Response>((resolve) => setTimeout(() => resolve(res), ms))
    let inFlight = 0
    let maxInFlight = 0
    const fetch = vi.fn().mockImplementation(async (input: string) => {
      inFlight++
      maxInFlight = Math.max(maxInFlight, inFlight)
      try {
        if (input.startsWith('https://open.spotify.com/oembed')) {
          return await delay(100, Response.json({ title: 'Racing into the Night', thumbnail_url: 'https://i.scdn.co/y' }))
        }
        if (input.startsWith('https://open.spotify.com/embed/track/')) {
          return await delay(100, embed(yoasobi))
        }
        return new Response('', { status: 404 })
      } finally {
        inFlight--
      }
    })
    vi.stubGlobal('fetch', fetch)

    const started = performance.now()
    const result = await call(spotify, `/api/spotify?url=${yoasobiUrl}`)
    const elapsed = performance.now() - started

    expect(result).toEqual({
      status: 200,
      body: { title: '夜に駆ける', artist: 'YOASOBI', thumbnail: 'https://i.scdn.co/y' },
    })
    expect(fetch.mock.calls[0]![0]).toBe(`https://open.spotify.com/oembed?url=${yoasobiUrl}`)
    expect(maxInFlight).toBe(2)
    expect(elapsed).toBeLessThan(180)
  })

  it('skips track embed metadata for non-track Spotify links', async () => {
    const fetch = upstream({
      'https://open.spotify.com/oembed': () => Response.json({ title: 'THE BOOK', thumbnail_url: 'https://i.scdn.co/a' }),
    })
    vi.stubGlobal('fetch', fetch)
    const albumUrl = encodeURIComponent('https://open.spotify.com/album/2hoKhipu6bG2FpYDXLUk7v')
    expect(await call(spotify, `/api/spotify?url=${albumUrl}`)).toEqual({
      status: 200,
      body: { title: 'THE BOOK', thumbnail: 'https://i.scdn.co/a' },
    })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch.mock.calls[0]![0]).toBe(`https://open.spotify.com/oembed?url=${albumUrl}`)
  })

  it('fetches up to 3 NetEase lyric candidates concurrently and preserves candidate order', async () => {
    const delay = (ms: number, res: Response) => new Promise<Response>((resolve) => setTimeout(() => resolve(res), ms))
    let lyricInFlight = 0
    let maxLyricInFlight = 0
    let lyricStageStart: number | undefined
    const lyricIds: string[] = []

    const fetch = vi.fn().mockImplementation(async (input: string) => {
      if (input.startsWith('https://open.spotify.com/embed/track/')) return embed(yoasobi)
      if (input.startsWith('https://lrclib.net/')) return new Response('', { status: 404 })
      if (input.startsWith('https://music.163.com/api/search/get')) {
        return Response.json({
          result: {
            songs: [
              { id: 101, name: '夜に駆ける', artists: [{ name: 'YOASOBI' }] },
              { id: 102, name: '夜に駆ける', artists: [{ name: 'YOASOBI' }] },
              { id: 103, name: '夜に駆ける', artists: [{ name: 'YOASOBI' }] },
              { id: 104, name: '夜に駆ける', artists: [{ name: 'YOASOBI' }] },
            ],
          },
        })
      }
      if (input.startsWith('https://music.163.com/api/song/lyric?')) {
        lyricStageStart ??= performance.now()
        const id = new URL(input).searchParams.get('id') ?? ''
        lyricIds.push(id)
        lyricInFlight++
        maxLyricInFlight = Math.max(maxLyricInFlight, lyricInFlight)
        try {
          if (id === '101') {
            await new Promise((resolve) => setTimeout(resolve, 100))
            throw new DOMException('timed out', 'TimeoutError')
          }
          if (id === '102') {
            return await delay(100, Response.json({ lrc: { lyric: '[00:01.00]二番目の候補の歌詞' } }))
          }
          if (id === '103') {
            // Resolves faster than candidate 102, but candidate 102 must still win in original order.
            return await delay(20, Response.json({ lrc: { lyric: '[00:01.00]三番目の候補の歌詞' } }))
          }
          return Response.json({ lrc: { lyric: '[00:01.00]四番目の候補の歌詞' } })
        } finally {
          lyricInFlight--
        }
      }
      return new Response('', { status: 404 })
    })
    vi.stubGlobal('fetch', fetch)

    const result = await call(spotify, `/api/spotify?url=${yoasobiUrl}&lyrics=1`)
    const lyricStageElapsed = performance.now() - (lyricStageStart ?? performance.now())

    expect(result).toEqual({
      status: 200,
      body: { lyrics: '二番目の候補の歌詞' },
    })
    expect(lyricIds).toEqual(['101', '102', '103'])
    expect(maxLyricInFlight).toBe(3)
    expect(lyricStageElapsed).toBeLessThan(180)
  })

  const abortableDelay = (ms: number, signal?: AbortSignal | null) =>
    new Promise<void>((resolve, reject) => {
      if (signal?.aborted) {
        reject(signal.reason ?? new DOMException('Aborted', 'AbortError'))
        return
      }
      const timer = setTimeout(resolve, ms)
      signal?.addEventListener(
        'abort',
        () => {
          clearTimeout(timer)
          reject(signal.reason ?? new DOMException('Aborted', 'AbortError'))
        },
        { once: true },
      )
    })

  it('short-circuits on a fast primary LRCLIB hit, aborts slow lower-priority siblings, and makes zero NetEase calls', async () => {
    const siblingSignals: AbortSignal[] = []
    let netEaseCalls = 0
    const fetch = vi.fn().mockImplementation(async (input: string, init?: RequestInit) => {
      if (input.startsWith('https://open.spotify.com/embed/track/')) return embed(yoasobi)
      if (input.startsWith('https://lrclib.net/api/get?')) {
        await abortableDelay(80, init?.signal)
        return Response.json({ trackName: '夜に駆ける', artistName: 'YOASOBI', plainLyrics: '沈むように溶けてゆくように' })
      }
      if (input.startsWith('https://lrclib.net/api/search?')) {
        if (init?.signal) siblingSignals.push(init.signal)
        await abortableDelay(1500, init?.signal)
        return Response.json([])
      }
      if (input.startsWith('https://music.163.com/')) {
        netEaseCalls++
        return new Response('', { status: 404 })
      }
      return new Response('', { status: 404 })
    })
    vi.stubGlobal('fetch', fetch)

    const started = performance.now()
    const res = await spotify(new Request(`https://site.example/api/spotify?url=${yoasobiUrl}&lyrics=1`))
    const elapsed = performance.now() - started

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ lyrics: '沈むように溶けてゆくように' })
    expect(res.headers.get('cache-control')).toContain('s-maxage=86400')
    expect(elapsed).toBeLessThan(200)
    expect(siblingSignals.length).toBe(1)
    expect(siblingSignals[0]!.aborted).toBe(true)
    expect(netEaseCalls).toBe(0)
  })

  it('holds a lower-priority LRCLIB hit while a higher-priority lookup is pending without fetching default-locale embed', async () => {
    let higherPrioritySettledAt: number | undefined
    let defaultEmbedCalls = 0

    const fetch = vi.fn().mockImplementation(async (input: string, init?: RequestInit) => {
      if (input === 'https://open.spotify.com/embed/track/6KcVn17IwE2D4HqZ70yYUL?locale=ja') {
        return embed({ title: 'Pain', artists: [{ name: '家入レオ' }], duration: 236000 })
      }
      if (input.startsWith('https://open.spotify.com/embed/track/')) {
        defaultEmbedCalls++
        return embed({ title: 'Pain', artists: [{ name: 'Leo Ieiri' }], duration: 236000 })
      }
      if (input.startsWith('https://lrclib.net/')) {
        const artist = new URL(input).searchParams.get('artist_name')
        const isGet = input.startsWith('https://lrclib.net/api/get?')
        if (artist === '家入レオ' && isGet) {
          // Priority 0: slower miss
          await abortableDelay(120, init?.signal)
          higherPrioritySettledAt = performance.now()
          return new Response('', { status: 404 })
        }
        if (artist === '家入レオ' && !isGet) {
          // Priority 1: fast hit while priority 0 is still pending
          await abortableDelay(30, init?.signal)
          return Response.json([{ trackName: 'Pain', artistName: '家入レオ', plainLyrics: '痛みを抱えて' }])
        }
        return new Response('', { status: 404 })
      }
      return new Response('', { status: 404 })
    })
    vi.stubGlobal('fetch', fetch)

    const url = encodeURIComponent('https://open.spotify.com/track/6KcVn17IwE2D4HqZ70yYUL')
    const started = performance.now()
    const result = await call(spotify, `/api/spotify?url=${url}&lyrics=1`)
    const finishedAt = performance.now()
    const elapsed = finishedAt - started

    expect(result).toEqual({ status: 200, body: { lyrics: '痛みを抱えて' } })
    expect(elapsed).toBeLessThan(250)
    expect(higherPrioritySettledAt).toBeDefined()
    expect(finishedAt).toBeGreaterThanOrEqual(higherPrioritySettledAt!)
    expect(defaultEmbedCalls).toBe(0)
  })

  it('starts NetEase immediately when LRCLIB misses before the hedge delay', async () => {
    const fetch = vi.fn().mockImplementation(async (input: string) => {
      if (input.startsWith('https://open.spotify.com/embed/track/')) return embed(yoasobi)
      if (input.startsWith('https://lrclib.net/')) return new Response('', { status: 404 })
      if (input.startsWith('https://music.163.com/api/search/get')) {
        return Response.json({
          result: { songs: [{ id: 101, name: '夜に駆ける', artists: [{ name: 'YOASOBI' }] }] },
        })
      }
      if (input.startsWith('https://music.163.com/api/song/lyric?id=101')) {
        return Response.json({ lrc: { lyric: '[00:01.00]沈むように' } })
      }
      return new Response('', { status: 404 })
    })
    vi.stubGlobal('fetch', fetch)

    const started = performance.now()
    const result = await call(spotify, `/api/spotify?url=${yoasobiUrl}&lyrics=1`)
    const elapsed = performance.now() - started

    expect(result).toEqual({ status: 200, body: { lyrics: '沈むように' } })
    // Must not wait for the 350ms hedge timer when LRCLIB misses immediately.
    expect(elapsed).toBeLessThan(150)
  })

  it('hedges NetEase during a 1200ms LRCLIB stall, completes under 900ms, and aborts stalled LRCLIB and slower NetEase siblings', async () => {
    const lrcSignals: AbortSignal[] = []
    let slowNetEaseSignal: AbortSignal | undefined
    const fetch = vi.fn().mockImplementation(async (input: string, init?: RequestInit) => {
      if (input.startsWith('https://open.spotify.com/embed/track/')) return embed(yoasobi)
      if (input.startsWith('https://lrclib.net/')) {
        if (init?.signal) lrcSignals.push(init.signal)
        await abortableDelay(1200, init?.signal)
        return new Response('', { status: 404 })
      }
      if (input.startsWith('https://music.163.com/api/search/get')) {
        await abortableDelay(120, init?.signal)
        return Response.json({
          result: {
            songs: [
              { id: 101, name: '夜に駆ける', artists: [{ name: 'YOASOBI' }] },
              { id: 102, name: '夜に駆ける', artists: [{ name: 'YOASOBI' }] },
            ],
          },
        })
      }
      if (input.startsWith('https://music.163.com/api/song/lyric?id=101')) {
        await abortableDelay(120, init?.signal)
        return Response.json({ lrc: { lyric: '[00:01.00]沈むように溶けてゆくように' } })
      }
      if (input.startsWith('https://music.163.com/api/song/lyric?id=102')) {
        slowNetEaseSignal = init?.signal ?? undefined
        await abortableDelay(1200, init?.signal)
        return Response.json({ lrc: { lyric: '[00:01.00]遅いコピー' } })
      }
      return new Response('', { status: 404 })
    })
    vi.stubGlobal('fetch', fetch)

    const started = performance.now()
    const result = await call(spotify, `/api/spotify?url=${yoasobiUrl}&lyrics=1`)
    const elapsed = performance.now() - started

    expect(result).toEqual({ status: 200, body: { lyrics: '沈むように溶けてゆくように' } })
    expect(elapsed).toBeLessThan(900)
    expect(lrcSignals.length).toBeGreaterThan(0)
    expect(lrcSignals.every((s) => s.aborted)).toBe(true)
    expect(slowNetEaseSignal?.aborted).toBe(true)
  })

  it('cancels the hedged NetEase fallback immediately if LRCLIB returns lyrics after the hedge timer fires', async () => {
    let netEaseSignal: AbortSignal | undefined
    const fetch = vi.fn().mockImplementation(async (input: string, init?: RequestInit) => {
      if (input.startsWith('https://open.spotify.com/embed/track/')) return embed(yoasobi)
      if (input.startsWith('https://lrclib.net/api/get?')) {
        await abortableDelay(420, init?.signal)
        return Response.json({ trackName: '夜に駆ける', artistName: 'YOASOBI', plainLyrics: '沈むように溶けてゆくように' })
      }
      if (input.startsWith('https://lrclib.net/api/search?')) {
        await abortableDelay(1500, init?.signal)
        return Response.json([])
      }
      if (input.startsWith('https://music.163.com/api/search/get')) {
        netEaseSignal = init?.signal ?? undefined
        await abortableDelay(1000, init?.signal)
        return Response.json({ result: { songs: [] } })
      }
      return new Response('', { status: 404 })
    })
    vi.stubGlobal('fetch', fetch)

    const result = await call(spotify, `/api/spotify?url=${yoasobiUrl}&lyrics=1`)
    expect(result).toEqual({ status: 200, body: { lyrics: '沈むように溶けてゆくように' } })
    expect(netEaseSignal).toBeDefined()
    expect(netEaseSignal!.aborted).toBe(true)
  })

  it('aborts all pending upstream requests immediately when the client request aborts', async () => {
    const upstreamSignals: AbortSignal[] = []
    let lrcStarted!: () => void
    const lrcStartedPromise = new Promise<void>((resolve) => {
      lrcStarted = resolve
    })

    const fetch = vi.fn().mockImplementation(async (input: string, init?: RequestInit) => {
      if (input.startsWith('https://open.spotify.com/embed/track/')) return embed(yoasobi)
      if (input.startsWith('https://lrclib.net/')) {
        if (init?.signal) upstreamSignals.push(init.signal)
        if (upstreamSignals.length >= 2) lrcStarted()
        return await new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
        })
      }
      return new Response('', { status: 404 })
    })
    vi.stubGlobal('fetch', fetch)

    const clientController = new AbortController()
    const requestPromise = spotify(
      new Request(`https://site.example/api/spotify?url=${yoasobiUrl}&lyrics=1`, { signal: clientController.signal }),
    )

    await lrcStartedPromise
    clientController.abort()

    const res = await requestPromise
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({})
    expect(upstreamSignals.length).toBe(2)
    expect(upstreamSignals.every((s) => s.aborted)).toBe(true)
  })

  it('reuses cached Japanese embed metadata across metadata and lyrics requests with zero default-locale fetches', async () => {
    let jaEmbedCalls = 0
    let defaultEmbedCalls = 0
    const fetch = vi.fn().mockImplementation(async (input: string) => {
      if (input.startsWith('https://open.spotify.com/oembed')) {
        return Response.json({ title: 'Racing into the Night', thumbnail_url: 'https://i.scdn.co/y' })
      }
      if (input === 'https://open.spotify.com/embed/track/3dPtXHP0oXQ4HCWHsOA9js?locale=ja') {
        jaEmbedCalls++
        return embed(yoasobi)
      }
      if (input === 'https://open.spotify.com/embed/track/3dPtXHP0oXQ4HCWHsOA9js') {
        defaultEmbedCalls++
        return embed({ title: 'Racing into the Night', artists: [{ name: 'YOASOBI' }], duration: 261000 })
      }
      if (input.startsWith('https://lrclib.net/api/get?')) {
        return Response.json({ trackName: '夜に駆ける', artistName: 'YOASOBI', plainLyrics: '沈むように溶けてゆくように' })
      }
      return new Response('', { status: 404 })
    })
    vi.stubGlobal('fetch', fetch)

    const metaRes = await call(spotify, `/api/spotify?url=${yoasobiUrl}`)
    expect(metaRes).toEqual({
      status: 200,
      body: { title: '夜に駆ける', artist: 'YOASOBI', thumbnail: 'https://i.scdn.co/y' },
    })

    const lyricsRes = await spotify(new Request(`https://site.example/api/spotify?url=${yoasobiUrl}&lyrics=1`))
    expect(lyricsRes.status).toBe(200)
    expect(await lyricsRes.json()).toEqual({ lyrics: '沈むように溶けてゆくように' })
    expect(lyricsRes.headers.get('cache-control')).toContain('s-maxage=86400')
    expect(jaEmbedCalls).toBe(1)
    expect(defaultEmbedCalls).toBe(0)
  })

  it('starts lyrics lookup immediately without blocking on a 6000ms stalled default-locale embed', async () => {
    let jaEmbedCalls = 0
    let defaultEmbedCalls = 0
    const fetch = vi.fn().mockImplementation(async (input: string, init?: RequestInit) => {
      if (input === 'https://open.spotify.com/embed/track/3dPtXHP0oXQ4HCWHsOA9js?locale=ja') {
        jaEmbedCalls++
        await abortableDelay(50, init?.signal)
        return embed(yoasobi)
      }
      if (input === 'https://open.spotify.com/embed/track/3dPtXHP0oXQ4HCWHsOA9js') {
        defaultEmbedCalls++
        await abortableDelay(6000, init?.signal)
        return embed({ title: 'Racing into the Night', artists: [{ name: 'YOASOBI' }], duration: 261000 })
      }
      if (input.startsWith('https://lrclib.net/api/get?')) {
        await abortableDelay(50, init?.signal)
        return Response.json({ trackName: '夜に駆ける', artistName: 'YOASOBI', plainLyrics: '沈むように溶けてゆくように' })
      }
      return new Response('', { status: 404 })
    })
    vi.stubGlobal('fetch', fetch)

    const started = performance.now()
    const res = await spotify(new Request(`https://site.example/api/spotify?url=${yoasobiUrl}&lyrics=1`))
    const elapsed = performance.now() - started

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ lyrics: '沈むように溶けてゆくように' })
    expect(elapsed).toBeLessThan(200)
    expect(jaEmbedCalls).toBe(1)
    expect(defaultEmbedCalls).toBe(0)
  })

  it('falls back to default-locale embed metadata when Japanese-metadata lookup returns no lyrics', async () => {
    const fetch = upstream({
      'https://open.spotify.com/embed/track/6KcVn17IwE2D4HqZ70yYUL?locale=ja': () =>
        embed({ title: 'Pain', artists: [{ name: '家入レオ' }], duration: 236000 }),
      'https://open.spotify.com/embed/track/6KcVn17IwE2D4HqZ70yYUL': () =>
        embed({ title: 'Pain', artists: [{ name: 'Leo Ieiri' }], duration: 236000 }),
      'https://lrclib.net/api/get?': () => new Response('', { status: 404 }),
    })
    const impl = fetch.getMockImplementation()!
    fetch.mockImplementation((input: string) => {
      if (input.startsWith('https://lrclib.net/api/get?') && new URL(input).searchParams.get('artist_name') === 'Leo Ieiri') {
        return Promise.resolve(Response.json({ trackName: 'Pain', artistName: 'Leo Ieiri', plainLyrics: '痛みを抱えて' }))
      }
      return impl(input)
    })
    vi.stubGlobal('fetch', fetch)

    const url = encodeURIComponent('https://open.spotify.com/track/6KcVn17IwE2D4HqZ70yYUL')
    const res = await spotify(new Request(`https://site.example/api/spotify?url=${url}&lyrics=1`))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ lyrics: '痛みを抱えて' })
    expect(res.headers.get('cache-control')).toContain('s-maxage=86400')

    const lrclibArtists = fetch.mock.calls
      .map(([input]) => String(input))
      .filter((u) => u.startsWith('https://lrclib.net/api/get?'))
      .map((u) => new URL(u).searchParams.get('artist_name'))
    expect(lrclibArtists).toEqual(['家入レオ', 'Leo Ieiri'])
  })

  it('normalizes Chinese-only kanji glyphs with japaneseGlyphs on staged and fallback lyrics', async () => {
    const fetch = vi.fn().mockImplementation(async (input: string) => {
      if (input === 'https://open.spotify.com/embed/track/6KcVn17IwE2D4HqZ70yYUL?locale=ja') {
        return embed({ title: 'Pain', artists: [{ name: '家入レオ' }], duration: 236000 })
      }
      if (input === 'https://open.spotify.com/embed/track/6KcVn17IwE2D4HqZ70yYUL') {
        return embed({ title: 'Pain', artists: [{ name: 'Leo Ieiri' }], duration: 236000 })
      }
      if (input.startsWith('https://lrclib.net/api/get?')) {
        const artist = new URL(input).searchParams.get('artist_name')
        if (artist === 'Leo Ieiri') {
          return Response.json({ trackName: 'Pain', artistName: 'Leo Ieiri', plainLyrics: '步いてゆく' })
        }
      }
      return new Response('', { status: 404 })
    })
    vi.stubGlobal('fetch', fetch)

    const url = encodeURIComponent('https://open.spotify.com/track/6KcVn17IwE2D4HqZ70yYUL')
    expect(await call(spotify, `/api/spotify?url=${url}&lyrics=1`)).toEqual({
      status: 200,
      body: { lyrics: '歩いてゆく' },
    })
  })

  it('falls back to NetEase using default-locale metadata when Japanese-metadata lookup misses on all providers', async () => {
    const fetch = vi.fn().mockImplementation(async (input: string, init?: RequestInit) => {
      if (input === 'https://open.spotify.com/embed/track/6KcVn17IwE2D4HqZ70yYUL?locale=ja') {
        return embed({ title: 'Pain', artists: [{ name: '家入レオ' }], duration: 236000 })
      }
      if (input === 'https://open.spotify.com/embed/track/6KcVn17IwE2D4HqZ70yYUL') {
        return embed({ title: 'Pain', artists: [{ name: 'Leo Ieiri' }], duration: 236000 })
      }
      if (input.startsWith('https://lrclib.net/')) {
        return new Response('', { status: 404 })
      }
      if (input === 'https://music.163.com/api/search/get') {
        const query = init?.body instanceof URLSearchParams ? init.body.get('s') : String(init?.body ?? '')
        if (query?.includes('Leo Ieiri')) {
          return Response.json({
            result: { songs: [{ id: 9001, name: 'Pain', artists: [{ name: 'Leo Ieiri' }] }] },
          })
        }
        return Response.json({ result: { songs: [] } })
      }
      if (input.startsWith('https://music.163.com/api/song/lyric?id=9001')) {
        return Response.json({ lrc: { lyric: '[00:05.00]痛みを抱えて' } })
      }
      return new Response('', { status: 404 })
    })
    vi.stubGlobal('fetch', fetch)

    const url = encodeURIComponent('https://open.spotify.com/track/6KcVn17IwE2D4HqZ70yYUL')
    expect(await call(spotify, `/api/spotify?url=${url}&lyrics=1`)).toEqual({
      status: 200,
      body: { lyrics: '痛みを抱えて' },
    })
  })

  it('falls back to default-locale embed when Japanese embed scrape fails', async () => {
    const fetch = vi.fn().mockImplementation(async (input: string) => {
      if (input === 'https://open.spotify.com/embed/track/6KcVn17IwE2D4HqZ70yYUL?locale=ja') {
        return new Response('', { status: 503 })
      }
      if (input === 'https://open.spotify.com/embed/track/6KcVn17IwE2D4HqZ70yYUL') {
        return embed({ title: 'Pain', artists: [{ name: 'Leo Ieiri' }], duration: 236000 })
      }
      if (input.startsWith('https://lrclib.net/api/get?')) {
        return Response.json({ trackName: 'Pain', artistName: 'Leo Ieiri', plainLyrics: '痛みを抱えて' })
      }
      return new Response('', { status: 404 })
    })
    vi.stubGlobal('fetch', fetch)

    const url = encodeURIComponent('https://open.spotify.com/track/6KcVn17IwE2D4HqZ70yYUL')
    expect(await call(spotify, `/api/spotify?url=${url}&lyrics=1`)).toEqual({
      status: 200,
      body: { lyrics: '痛みを抱えて' },
    })
  })

  it('never caches failed responses, parse errors, or timeouts from fetchTrackMeta', async () => {
    let attempt = 0
    const fetch = vi.fn().mockImplementation(async (input: string) => {
      if (input.startsWith('https://open.spotify.com/oembed')) {
        return Response.json({ title: 'Racing into the Night', thumbnail_url: 'https://i.scdn.co/y' })
      }
      if (input === 'https://open.spotify.com/embed/track/3dPtXHP0oXQ4HCWHsOA9js?locale=ja') {
        attempt++
        if (attempt === 1) return new Response('', { status: 500 })
        if (attempt === 2) return new Response('<html>not json</html>', { status: 200 })
        if (attempt === 3) throw new DOMException('timed out', 'TimeoutError')
        return embed(yoasobi)
      }
      return new Response('', { status: 404 })
    })
    vi.stubGlobal('fetch', fetch)

    expect(await call(spotify, `/api/spotify?url=${yoasobiUrl}`)).toEqual({
      status: 200,
      body: { title: 'Racing into the Night', thumbnail: 'https://i.scdn.co/y' },
    })
    expect(await call(spotify, `/api/spotify?url=${yoasobiUrl}`)).toEqual({
      status: 200,
      body: { title: 'Racing into the Night', thumbnail: 'https://i.scdn.co/y' },
    })
    expect(await call(spotify, `/api/spotify?url=${yoasobiUrl}`)).toEqual({
      status: 200,
      body: { title: 'Racing into the Night', thumbnail: 'https://i.scdn.co/y' },
    })
    // Fourth call succeeds and caches the parsed metadata.
    expect(await call(spotify, `/api/spotify?url=${yoasobiUrl}`)).toEqual({
      status: 200,
      body: { title: '夜に駆ける', artist: 'YOASOBI', thumbnail: 'https://i.scdn.co/y' },
    })
    // Fifth call hits the cache without another embed fetch.
    expect(await call(spotify, `/api/spotify?url=${yoasobiUrl}`)).toEqual({
      status: 200,
      body: { title: '夜に駆ける', artist: 'YOASOBI', thumbnail: 'https://i.scdn.co/y' },
    })
    expect(attempt).toBe(4)
  })

  it('deduplicates concurrent embed fetches and keeps shared fetch alive when only one caller aborts', async () => {
    let embedCalls = 0
    let embedSignalAborted = false
    let releaseEmbed!: () => void
    const embedStarted = new Promise<void>((resolve) => {
      releaseEmbed = resolve
    })
    let finishEmbed!: () => void
    const embedGate = new Promise<void>((resolve) => {
      finishEmbed = resolve
    })

    const fetch = vi.fn().mockImplementation(async (input: string, init?: RequestInit) => {
      if (input.startsWith('https://open.spotify.com/oembed')) {
        return Response.json({ title: 'Racing into the Night', thumbnail_url: 'https://i.scdn.co/y' })
      }
      if (input === 'https://open.spotify.com/embed/track/3dPtXHP0oXQ4HCWHsOA9js?locale=ja') {
        embedCalls++
        init?.signal?.addEventListener('abort', () => {
          embedSignalAborted = true
        })
        releaseEmbed()
        await embedGate
        return embed(yoasobi)
      }
      if (input.startsWith('https://lrclib.net/api/get?')) {
        return Response.json({ trackName: '夜に駆ける', artistName: 'YOASOBI', plainLyrics: '沈むように溶けてゆくように' })
      }
      return new Response('', { status: 404 })
    })
    vi.stubGlobal('fetch', fetch)

    const controllerA = new AbortController()
    const controllerB = new AbortController()
    const reqA = spotify(new Request(`https://site.example/api/spotify?url=${yoasobiUrl}`, { signal: controllerA.signal }))
    const reqB = spotify(new Request(`https://site.example/api/spotify?url=${yoasobiUrl}&lyrics=1`, { signal: controllerB.signal }))

    await embedStarted
    // Abort caller A while caller B is still awaiting the same in-flight embed fetch.
    controllerA.abort()
    const resA = await reqA
    expect(resA.headers.get('Cache-Control')).toBe('no-store')
    expect(embedSignalAborted).toBe(false)

    // Complete the shared upstream embed fetch; caller B must succeed with 1 total embed fetch.
    finishEmbed()
    const resB = await reqB
    expect(resB.status).toBe(200)
    expect(await resB.json()).toEqual({ lyrics: '沈むように溶けてゆくように' })
    expect(embedCalls).toBe(1)
  })

  it('keeps lyric stages sequential: Stage 2 waits for a slow Stage 1 NetEase miss', async () => {
    const events: string[] = []
    let releaseNetEase!: () => void
    const netEaseHeld = new Promise<void>((resolve) => { releaseNetEase = resolve })
    const fetch = vi.fn().mockImplementation(async (input: string) => {
      if (input === 'https://open.spotify.com/embed/track/6KcVn17IwE2D4HqZ70yYUL?locale=ja') {
        return embed({ title: '春風', artists: [{ name: '家入レオ' }], duration: 236000 })
      }
      if (input === 'https://open.spotify.com/embed/track/6KcVn17IwE2D4HqZ70yYUL') {
        events.push('default-embed')
        return embed({ title: 'Harukaze', artists: [{ name: 'Leo Ieiri' }], duration: 236000 })
      }
      if (input.startsWith('https://lrclib.net/api/get?')) {
        const artist = new URL(input).searchParams.get('artist_name')
        if (artist === 'Leo Ieiri') {
          return Response.json({ trackName: 'Harukaze', artistName: 'Leo Ieiri', plainLyrics: '春の風が吹く' })
        }
        return new Response('', { status: 404 })
      }
      if (input.startsWith('https://lrclib.net/api/search?')) return new Response('', { status: 404 })
      if (input === 'https://music.163.com/api/search/get') {
        events.push('netease-start')
        await netEaseHeld
        events.push('netease-miss')
        return Response.json({ result: { songs: [] } })
      }
      return new Response('', { status: 404 })
    })
    vi.stubGlobal('fetch', fetch)

    const url = encodeURIComponent('https://open.spotify.com/track/6KcVn17IwE2D4HqZ70yYUL')
    const pending = spotify(new Request(`https://site.example/api/spotify?url=${url}&lyrics=1`))
    await new Promise((resolve) => setTimeout(resolve, 150))
    expect(events).toEqual(['netease-start'])

    releaseNetEase()
    const res = await pending
    expect(await res.json()).toEqual({ lyrics: '春の風が吹く' })
    expect(events).toEqual(['netease-start', 'netease-miss', 'default-embed'])
  })

  it('never starts Stage 2 when Stage 1 NetEase finds the lyrics', async () => {
    let defaultEmbedCalls = 0
    const fetch = vi.fn().mockImplementation(async (input: string, init?: RequestInit) => {
      if (input === 'https://open.spotify.com/embed/track/6KcVn17IwE2D4HqZ70yYUL?locale=ja') {
        return embed({ title: 'Pain', artists: [{ name: '家入レオ' }], duration: 236000 })
      }
      if (input === 'https://open.spotify.com/embed/track/6KcVn17IwE2D4HqZ70yYUL') {
        defaultEmbedCalls += 1
        return embed({ title: 'Pain', artists: [{ name: 'Leo Ieiri' }], duration: 236000 })
      }
      if (input.startsWith('https://lrclib.net/')) return new Response('', { status: 404 })
      if (input === 'https://music.163.com/api/search/get') {
        await abortableDelay(80, init?.signal)
        return Response.json({
          result: { songs: [{ id: 101, name: 'Pain', artists: [{ name: '家入レオ' }] }] },
        })
      }
      if (input.startsWith('https://music.163.com/api/song/lyric?id=101')) {
        return Response.json({ lrc: { lyric: '[00:01.00]步いてゆく' } })
      }
      return new Response('', { status: 404 })
    })
    vi.stubGlobal('fetch', fetch)

    const url = encodeURIComponent('https://open.spotify.com/track/6KcVn17IwE2D4HqZ70yYUL')
    const res = await spotify(new Request(`https://site.example/api/spotify?url=${url}&lyrics=1`))

    expect(await res.json()).toEqual({ lyrics: '歩いてゆく' })
    expect(defaultEmbedCalls).toBe(0)
  })

  /** Hands out AbortSignal.timeout signals that only fire when the test says so, keyed by their delay. */
  function manualTimeouts() {
    const byMs = new Map<number, AbortController[]>()
    const spy = vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms: number) => {
      const controller = new AbortController()
      byMs.set(ms, [...(byMs.get(ms) ?? []), controller])
      return controller.signal
    })
    return {
      created: (ms: number) => byMs.get(ms)?.length ?? 0,
      fire: (ms: number) => {
        for (const controller of byMs.get(ms) ?? []) {
          if (!controller.signal.aborted) controller.abort(new DOMException('The operation timed out.', 'TimeoutError'))
        }
      },
      restore: () => spy.mockRestore(),
    }
  }
  const NETEASE_TIMEOUT_MS = 2000
  const LYRICS_BUDGET_MS = 7500
  const UPSTREAM_TIMEOUT_MS = 5000

  it('caps a single NetEase attempt across search POST and lyric GET with one shared NETEASE_TIMEOUT_MS timeout', async () => {
    const timers = manualTimeouts()
    try {
      let searchSignal: AbortSignal | undefined
      let lyricSignal: AbortSignal | undefined
      let lyricStarted!: () => void
      const lyricRequested = new Promise<void>((resolve) => { lyricStarted = resolve })
      const fetch = vi.fn().mockImplementation(async (input: string, init?: RequestInit) => {
        if (input.startsWith('https://open.spotify.com/embed/track/')) return embed(yoasobi)
        if (input.startsWith('https://lrclib.net/')) return new Response('', { status: 404 })
        if (input === 'https://music.163.com/api/search/get') {
          searchSignal = init?.signal ?? undefined
          return Response.json({
            result: { songs: [{ id: 501, name: '夜に駆ける', artists: [{ name: 'YOASOBI' }] }] },
          })
        }
        if (input.startsWith('https://music.163.com/api/song/lyric?id=501')) {
          lyricSignal = init?.signal ?? undefined
          lyricStarted()
          await abortableDelay(10_000, init?.signal)
          return Response.json({ lrc: { lyric: '[00:01.00]遅すぎる歌詞' } })
        }
        return new Response('', { status: 404 })
      })
      vi.stubGlobal('fetch', fetch)

      const pending = spotify(new Request(`https://site.example/api/spotify?url=${yoasobiUrl}&lyrics=1`))
      await lyricRequested
      expect(timers.created(NETEASE_TIMEOUT_MS)).toBe(1)
      expect(lyricSignal!.aborted).toBe(false)

      // Only the attempt timeout fires; the 5s per-call timeouts and the lyrics deadline never do.
      timers.fire(NETEASE_TIMEOUT_MS)
      const res = await pending

      // A miss that rests on a timed-out attempt is not a confirmed "no lyrics": mark it and cache it nowhere.
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ incomplete: true })
      expect(res.headers.get('Cache-Control')).toBe('no-store')
      expect(lyricSignal!.aborted).toBe(true)
      expect(searchSignal!.aborted).toBe(true)
      expect(timers.created(UPSTREAM_TIMEOUT_MS)).toBeGreaterThan(0)

      // Nothing was cached: once NetEase answers, the same track is looked up again and found.
      fetch.mockImplementation(async (input: string) => {
        if (input.startsWith('https://open.spotify.com/embed/track/')) return embed(yoasobi)
        if (input.startsWith('https://lrclib.net/')) return new Response('', { status: 404 })
        if (input === 'https://music.163.com/api/search/get') {
          return Response.json({ result: { songs: [{ id: 501, name: '夜に駆ける', artists: [{ name: 'YOASOBI' }] }] } })
        }
        if (input.startsWith('https://music.163.com/api/song/lyric?id=501')) {
          return Response.json({ lrc: { lyric: '[00:01.00]沈むように溶けてゆくように' } })
        }
        return new Response('', { status: 404 })
      })
      const retry = await spotify(new Request(`https://site.example/api/spotify?url=${yoasobiUrl}&lyrics=1`))
      expect(await retry.json()).toEqual({ lyrics: '沈むように溶けてゆくように' })
    } finally {
      timers.restore()
    }
  })

  it('marks the miss incomplete and uncacheable when an LRCLIB request timed out and nothing else found lyrics', async () => {
    vi.stubGlobal('fetch', upstream({
      'https://open.spotify.com/embed/track/': () => embed(yoasobi),
      'https://lrclib.net/': () => Promise.reject(new DOMException('timed out', 'TimeoutError')),
      'https://music.163.com/api/search/get': () => Response.json({ result: { songs: [] } }),
    }))
    const res = await spotify(new Request(`https://site.example/api/spotify?url=${yoasobiUrl}&lyrics=1`))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ incomplete: true })
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })

  it('enforces the aggregate lyrics deadline when all upstream providers hang, failing with no-store instead of a miss', async () => {
    const timers = manualTimeouts()
    try {
      const upstreamSignals: AbortSignal[] = []
      let hangUpstreams = true
      let fetchStarted!: () => void
      const firstFetch = new Promise<void>((resolve) => { fetchStarted = resolve })
      const fetch = vi.fn().mockImplementation(async (input: string, init?: RequestInit) => {
        if (hangUpstreams) {
          if (init?.signal) upstreamSignals.push(init.signal)
          fetchStarted()
          return await new Promise<Response>((_, reject) => {
            init?.signal?.addEventListener('abort', () => reject(init.signal?.reason ?? new DOMException('Aborted', 'AbortError')), {
              once: true,
            })
          })
        }
        if (input.startsWith('https://open.spotify.com/embed/track/')) return embed(yoasobi)
        if (input.startsWith('https://lrclib.net/api/get?')) {
          return Response.json({ trackName: '夜に駆ける', artistName: 'YOASOBI', plainLyrics: '沈むように溶けてゆくように' })
        }
        return new Response('', { status: 404 })
      })
      vi.stubGlobal('fetch', fetch)

      const pending = spotify(new Request(`https://site.example/api/spotify?url=${yoasobiUrl}&lyrics=1`))
      await firstFetch
      expect(timers.created(LYRICS_BUDGET_MS)).toBe(1)
      timers.fire(LYRICS_BUDGET_MS)
      const res = await pending

      expect(res.status).toBe(504)
      expect(await res.json()).toEqual({ error: 'Lyrics lookup timed out', code: 'lyrics_failed' })
      expect(res.headers.get('Cache-Control')).toBe('no-store')
      expect(upstreamSignals.length).toBeGreaterThan(0)
      expect(upstreamSignals.every((s) => s.aborted)).toBe(true)

      // Timed-out lookup must not poison the origin cache; a retry succeeds immediately once upstream recovers.
      hangUpstreams = false
      const retryRes = await spotify(new Request(`https://site.example/api/spotify?url=${yoasobiUrl}&lyrics=1`))
      expect(retryRes.status).toBe(200)
      expect(await retryRes.json()).toEqual({ lyrics: '沈むように溶けてゆくように' })
      expect(retryRes.headers.get('cache-control')).toContain('s-maxage=86400')
    } finally {
      timers.restore()
    }
  })
})

describe('trackMetaCache', () => {
  it('expires cached entries after TTL and refetches', async () => {
    let currentTime = 1_000
    const cache = createTrackMetaCache({ ttlMs: 5_000, maxEntries: 10, now: () => currentTime })
    let fetches = 0

    const first = await cache.getOrFetch('t1:ja', async () => {
      fetches++
      return { title: 'First', artists: ['A'] }
    })
    expect(first).toEqual({ title: 'First', artists: ['A'] })
    expect(fetches).toBe(1)

    currentTime += 4_999
    const hit = await cache.getOrFetch('t1:ja', async () => {
      fetches++
      return { title: 'Second', artists: ['A'] }
    })
    expect(hit).toEqual({ title: 'First', artists: ['A'] })
    expect(fetches).toBe(1)

    currentTime += 1
    const expired = await cache.getOrFetch('t1:ja', async () => {
      fetches++
      return { title: 'Second', artists: ['A'] }
    })
    expect(expired).toEqual({ title: 'Second', artists: ['A'] })
    expect(fetches).toBe(2)
  })

  it('evicts the oldest entry when maxEntries cap is exceeded', async () => {
    let currentTime = 1_000
    const cache = createTrackMetaCache({ ttlMs: 60_000, maxEntries: 2, now: () => currentTime })
    const fetchedKeys: string[] = []
    const fetchFor = (key: string) =>
      cache.getOrFetch(key, async () => {
        fetchedKeys.push(key)
        return { title: key, artists: [] }
      })

    await fetchFor('k1')
    currentTime += 10
    await fetchFor('k2')
    expect(cache.size()).toBe(2)

    currentTime += 10
    await fetchFor('k3')
    expect(cache.size()).toBe(2)

    // k2 and k3 remain cached; k1 was evicted as the oldest entry.
    await fetchFor('k2')
    await fetchFor('k3')
    expect(fetchedKeys).toEqual(['k1', 'k2', 'k3'])

    await fetchFor('k1')
    expect(fetchedKeys).toEqual(['k1', 'k2', 'k3', 'k1'])
  })

  it('aborts shared upstream fetch only when all awaiting callers abort', async () => {
    const cache = createTrackMetaCache()
    let upstreamSignal: AbortSignal | undefined
    let started!: () => void
    const startedPromise = new Promise<void>((resolve) => {
      started = resolve
    })

    const fetcher = (signal: AbortSignal) => {
      upstreamSignal = signal
      started()
      return new Promise<undefined>((resolve) => {
        signal.addEventListener('abort', () => resolve(undefined), { once: true })
      })
    }

    const c1 = new AbortController()
    const c2 = new AbortController()
    const p1 = cache.getOrFetch('shared:ja', fetcher, c1.signal)
    const p2 = cache.getOrFetch('shared:ja', fetcher, c2.signal)

    await startedPromise
    c1.abort()
    expect(await p1).toBeUndefined()
    expect(upstreamSignal?.aborted).toBe(false)

    c2.abort()
    expect(await p2).toBeUndefined()
    expect(upstreamSignal?.aborted).toBe(true)
  })

  it('resolves to undefined without caching on fetcher errors, undefined results, or pre-aborted signals', async () => {
    const cache = createTrackMetaCache()
    let calls = 0

    const aborted = new AbortController()
    aborted.abort()
    expect(
      await cache.getOrFetch(
        'pre-aborted',
        async () => {
          calls++
          return { title: 'Should not run', artists: [] }
        },
        aborted.signal,
      ),
    ).toBeUndefined()
    expect(calls).toBe(0)
    expect(cache.size()).toBe(0)

    expect(
      await cache.getOrFetch('err', async () => {
        calls++
        throw new Error('upstream failed')
      }),
    ).toBeUndefined()
    expect(cache.size()).toBe(0)

    expect(
      await cache.getOrFetch('miss', async () => {
        calls++
        return undefined
      }),
    ).toBeUndefined()
    expect(cache.size()).toBe(0)

    // Subsequent call after error retries and succeeds.
    expect(
      await cache.getOrFetch('err', async () => {
        calls++
        return { title: 'Recovered', artists: ['Artist'] }
      }),
    ).toEqual({ title: 'Recovered', artists: ['Artist'] })
    expect(calls).toBe(3)
    expect(cache.size()).toBe(1)
  })

  it('clears trackMetaCache and aborts in-flight fetches via resetOriginCaches()', async () => {
    await trackMetaCache.getOrFetch('cached:ja', async () => ({ title: 'Cached', artists: ['A'] }))
    expect(trackMetaCache.size()).toBe(1)

    let inFlightSignal: AbortSignal | undefined
    let release!: () => void
    const pending = trackMetaCache.getOrFetch('inflight:ja', (signal) => {
      inFlightSignal = signal
      return new Promise((resolve) => {
        release = () => resolve({ title: 'Late', artists: ['B'] })
      })
    })
    await Promise.resolve()

    resetOriginCaches()
    expect(trackMetaCache.size()).toBe(0)
    expect(inFlightSignal?.aborted).toBe(true)

    release()
    await pending
    expect(trackMetaCache.size()).toBe(0)
  })
})

describe('api/locale', () => {
  it("returns Vercel's country header, uncached", async () => {
    const res = locale(new Request('https://site.example/api/locale', { headers: { 'x-vercel-ip-country': 'AR' } }))
    expect(await res.json()).toEqual({ country: 'AR' })
    expect(res.headers.get('cache-control')).toBe('private, no-store')
    expect(await locale(new Request('https://site.example/api/locale')).json()).toEqual({ country: null })
  })
})

describe('api/languages', () => {
  it("returns DeepL's target languages with configured: true", async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    const fetch = vi.fn().mockResolvedValue(
      Response.json([
        { language: 'ES', name: 'Spanish', supports_formality: true },
        { language: 'ES-419', name: 'Spanish (Latin American)', supports_formality: true },
      ]),
    )
    vi.stubGlobal('fetch', fetch)
    const res = await languages()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      configured: true,
      languages: [
        { code: 'ES', name: 'Spanish' },
        { code: 'ES-419', name: 'Spanish (Latin American)' },
      ],
    })
    expect(fetch.mock.calls[0]![0]).toBe('https://api-free.deepl.com/v2/languages?type=target')
  })

  it('returns HTTP 200 with configured: false and fallback languages when DEEPL_API_KEY is unset', async () => {
    vi.stubEnv('DEEPL_API_KEY', '')
    const res = await languages()
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.configured).toBe(false)
    expect(Array.isArray(body.languages)).toBe(true)
    expect(body.languages.length).toBeGreaterThan(0)
  })

  it('gives up on DeepL after a few seconds', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    const fetch = vi.fn().mockRejectedValue(new DOMException('The operation timed out.', 'TimeoutError'))
    vi.stubGlobal('fetch', fetch)
    const res = await languages()
    expect({ status: res.status, body: await res.json() }).toEqual({
      status: 504,
      body: { error: 'Translation timed out. Please try again.', code: 'timeout', retryable: true },
    })
    expect(fetch.mock.calls[0]![1].signal).toBeInstanceOf(AbortSignal)
  })

  it('rejects a DeepL answer that is not a language list', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>busy</html>')))
    const res = await languages()
    expect({ status: res.status, body: await res.json() }).toEqual({
      status: 502,
      body: { error: 'Could not load translation languages.', code: 'empty_response', retryable: true },
    })
  })

  it('rejects unexpected query parameters on /api/reader/languages', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const res = await languages(new Request('https://site.example/api/reader/languages?cb=1'))
    expect(res.status).toBe(400)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('throttles burst /api/reader/languages requests with HTTP 429 and Retry-After', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    const fetch = vi.fn().mockImplementation(() =>
      Promise.resolve(Response.json([{ language: 'ES', name: 'Spanish' }])),
    )
    vi.stubGlobal('fetch', fetch)
    for (let i = 0; i < 10; i += 1) {
      const res = await languages(new Request('https://site.example/api/reader/languages', {
        headers: { 'x-vercel-forwarded-for': '203.0.113.77' },
      }))
      expect(res.status).toBe(200)
    }
    const blocked = await languages(new Request('https://site.example/api/reader/languages', {
      headers: { 'x-vercel-forwarded-for': '203.0.113.77' },
    }))
    expect(blocked.status).toBe(429)
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThanOrEqual(1)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('exits early with no-store for pre-aborted /api/reader/languages requests without rate-limit charges or DeepL calls', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    const fetch = vi.fn().mockResolvedValue(Response.json([{ language: 'ES', name: 'Spanish' }]))
    vi.stubGlobal('fetch', fetch)

    for (let i = 0; i < 11; i += 1) {
      const controller = new AbortController()
      controller.abort()
      const res = await languages(
        new Request('https://site.example/api/reader/languages', {
          headers: { 'x-vercel-forwarded-for': '203.0.113.88' },
          signal: controller.signal,
        }),
      )
      expect(res.headers.get('Cache-Control')).toBe('no-store')
      expect(await res.json()).toEqual({})
    }
    expect(fetch).not.toHaveBeenCalled()

    const liveRes = await languages(
      new Request('https://site.example/api/reader/languages', {
        headers: { 'x-vercel-forwarded-for': '203.0.113.88' },
      }),
    )
    expect(liveRes.status).toBe(200)
    expect(await liveRes.json()).toEqual({
      configured: true,
      languages: [{ code: 'ES', name: 'Spanish' }],
    })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('aborts upstream DeepL call and skips cache when the sole /api/reader/languages waiter aborts mid-flight', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    const upstreamSignals: AbortSignal[] = []
    let started!: () => void
    const startedPromise = new Promise<void>((resolve) => {
      started = resolve
    })

    const fetch = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      if (init?.signal) upstreamSignals.push(init.signal)
      if (upstreamSignals.length === 1) {
        started()
        return new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
        })
      }
      return Promise.resolve(Response.json([{ language: 'FR', name: 'French' }]))
    })
    vi.stubGlobal('fetch', fetch)

    const controller = new AbortController()
    const abortedPromise = languages(
      new Request('https://site.example/api/reader/languages', { signal: controller.signal }),
    )

    await startedPromise
    expect(upstreamSignals[0]!.aborted).toBe(false)
    controller.abort()

    const abortedRes = await abortedPromise
    expect(abortedRes.headers.get('Cache-Control')).toBe('no-store')
    expect(await abortedRes.json()).toEqual({})
    expect(upstreamSignals[0]!.aborted).toBe(true)

    const retryRes = await languages(new Request('https://site.example/api/reader/languages'))
    expect(retryRes.status).toBe(200)
    expect(await retryRes.json()).toEqual({
      configured: true,
      languages: [{ code: 'FR', name: 'French' }],
    })
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('keeps shared /api/reader/languages upstream fetch alive and caches result when one of two waiters aborts', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    let upstreamSignal: AbortSignal | undefined
    let releaseDeepL!: () => void
    let started!: () => void
    const startedPromise = new Promise<void>((resolve) => {
      started = resolve
    })
    const gate = new Promise<void>((resolve) => {
      releaseDeepL = resolve
    })

    const fetch = vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
      upstreamSignal = init?.signal ?? undefined
      started()
      await gate
      return Response.json([{ language: 'DE', name: 'German' }])
    })
    vi.stubGlobal('fetch', fetch)

    const controller = new AbortController()
    const abortedWaiter = languages(
      new Request('https://site.example/api/reader/languages', { signal: controller.signal }),
    )
    const liveWaiter = languages(new Request('https://site.example/api/reader/languages'))

    await startedPromise
    controller.abort()

    const abortedRes = await abortedWaiter
    expect(abortedRes.headers.get('Cache-Control')).toBe('no-store')
    expect(upstreamSignal?.aborted).toBe(false)

    releaseDeepL()
    const liveRes = await liveWaiter
    expect(liveRes.status).toBe(200)
    expect(await liveRes.json()).toEqual({
      configured: true,
      languages: [{ code: 'DE', name: 'German' }],
    })
    expect(fetch).toHaveBeenCalledTimes(1)

    const cachedRes = await languages(new Request('https://site.example/api/reader/languages'))
    expect(cachedRes.status).toBe(200)
    expect(await cachedRes.json()).toEqual({
      configured: true,
      languages: [{ code: 'DE', name: 'German' }],
    })
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})

describe('layered browser and origin LRU caching', () => {
  it('returns both max-age and s-maxage Cache-Control headers on languages, translate, and spotify routes', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    const fetch = vi.fn().mockImplementation((input: string) => {
      if (input.includes('/v2/languages')) {
        return Promise.resolve(Response.json([{ language: 'ES', name: 'Spanish' }]))
      }
      if (input.includes('/v2/translate')) {
        return Promise.resolve(Response.json({ translations: [{ text: 'Cat' }] }))
      }
      if (input.startsWith('https://open.spotify.com/oembed')) {
        return Promise.resolve(Response.json({ title: '夜に駆ける', thumbnail_url: 'https://i.scdn.co/y' }))
      }
      return Promise.resolve(new Response('', { status: 404 }))
    })
    vi.stubGlobal('fetch', fetch)

    const langRes = await languages(new Request('https://site.example/api/reader/languages'))
    expect(langRes.headers.get('cache-control')).toContain('max-age=86400')
    expect(langRes.headers.get('cache-control')).toContain('s-maxage=86400')

    const translateRes = await translate(new Request('https://site.example/api/reader/translate?text=猫&to=EN-US&v=2'))
    expect(translateRes.headers.get('cache-control')).toContain('max-age=86400')
    expect(translateRes.headers.get('cache-control')).toContain('s-maxage=2592000')

    const spotifyUrl = encodeURIComponent('https://open.spotify.com/album/3dPtXHP0oXQ4HCWHsOA9js')
    const spotifyRes = await spotify(new Request(`https://site.example/api/reader/spotify?url=${spotifyUrl}`))
    expect(spotifyRes.headers.get('cache-control')).toContain('max-age=86400')
    expect(spotifyRes.headers.get('cache-control')).toContain('s-maxage=86400')

    const localeRes = locale(new Request('https://site.example/api/reader/locale'))
    expect(localeRes.headers.get('cache-control')).toBe('private, no-store')
  })

  it('reuses origin cache on repeat requests across languages, translate, and spotify (hits and misses) without duplicate upstream fetches', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    const fetch = vi.fn().mockImplementation((input: string) => {
      if (input.includes('/v2/languages')) {
        return Promise.resolve(Response.json([{ language: 'ES', name: 'Spanish' }]))
      }
      if (input.includes('/v2/translate')) {
        return Promise.resolve(Response.json({ translations: [{ text: 'Flower garland' }] }))
      }
      if (input.startsWith('https://open.spotify.com/oembed')) {
        return Promise.resolve(Response.json({ title: '花鬘', thumbnail_url: 'https://i.scdn.co/x' }))
      }
      return Promise.resolve(new Response('', { status: 404 }))
    })
    vi.stubGlobal('fetch', fetch)

    // Languages: 2 requests -> 1 upstream call
    const l1 = await languages(new Request('https://site.example/api/reader/languages'))
    const l2 = await languages(new Request('https://site.example/api/reader/languages'))
    expect(await l1.json()).toEqual(await l2.json())

    // Translate: 2 requests -> 1 upstream call
    const t1 = await call(translate, '/api/reader/translate?text=花鬘&to=EN-US&v=2')
    const t2 = await call(translate, '/api/reader/translate?text=花鬘&to=EN-US&v=2')
    expect(t1).toEqual(t2)

    // Spotify album metadata: 2 requests -> 1 upstream call
    const albumUrl = encodeURIComponent('https://open.spotify.com/album/2hoKhipu6bG2FpYDXLUk7v')
    const s1 = await call(spotify, `/api/reader/spotify?url=${albumUrl}`)
    const s2 = await call(spotify, `/api/reader/spotify?url=${albumUrl}`)
    expect(s1).toEqual(s2)

    expect(fetch).toHaveBeenCalledTimes(3)

    // Spotify lyrics miss: 2 requests -> miss is cached briefly so second request makes 0 upstream calls
    const trackUrl = encodeURIComponent('https://open.spotify.com/track/2hoKhipu6bG2FpYDXLUk7v')
    const callsBeforeMiss = fetch.mock.calls.length
    const m1 = await spotify(new Request(`https://site.example/api/reader/spotify?url=${trackUrl}&lyrics=1`))
    expect(m1.status).toBe(200)
    expect(await m1.json()).toEqual({})
    expect(m1.headers.get('cache-control')).toBe('public, max-age=600, s-maxage=600')
    const callsAfterFirstMiss = fetch.mock.calls.length
    expect(callsAfterFirstMiss).toBeGreaterThan(callsBeforeMiss)

    const m2 = await spotify(new Request(`https://site.example/api/reader/spotify?url=${trackUrl}&lyrics=1`))
    expect(m2.status).toBe(200)
    expect(await m2.json()).toEqual({})
    expect(m2.headers.get('cache-control')).toBe('public, max-age=600, s-maxage=600')
    expect(fetch.mock.calls.length).toBe(callsAfterFirstMiss)
  })

  it('does not cache upstream error responses so subsequent retries succeed', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValueOnce(Response.json({ translations: [{ text: 'Cat' }] }))
    vi.stubGlobal('fetch', fetch)

    const failed = await call(translate, '/api/reader/translate?text=猫&to=EN-US&v=2')
    expect(failed.status).toBe(502)

    const succeeded = await call(translate, '/api/reader/translate?text=猫&to=EN-US&v=2')
    expect(succeeded).toEqual({ status: 200, body: { text: 'Cat' } })
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('coalesces concurrent identical requests into a single upstream fetch (single-flight)', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'key:fx')
    let releaseDeepL!: () => void
    const gate = new Promise<void>((resolve) => {
      releaseDeepL = resolve
    })
    const fetch = vi.fn().mockImplementation(async () => {
      await gate
      return Response.json({ translations: [{ text: 'Coalesced' }] })
    })
    vi.stubGlobal('fetch', fetch)

    const p1 = call(translate, '/api/reader/translate?text=猫&to=EN-US&v=2')
    const p2 = call(translate, '/api/reader/translate?text=猫&to=EN-US&v=2')
    const p3 = call(translate, '/api/reader/translate?text=猫&to=EN-US&v=2')

    await Promise.resolve()
    releaseDeepL()

    const [r1, r2, r3] = await Promise.all([p1, p2, p3])
    expect(r1).toEqual({ status: 200, body: { text: 'Coalesced' } })
    expect(r2).toEqual(r1)
    expect(r3).toEqual(r1)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('enforces TTL expiration, LRU entry eviction, byte-size bounds, and single-flight in OriginCache', async () => {
    let clock = 1_000
    const cache = createOriginCache<string>({
      maxEntries: 2,
      maxBytes: 120,
      defaultTtlMs: 500,
      now: () => clock,
    })

    // LRU entry eviction: accessing "a" promotes it so "b" is evicted when "c" is inserted.
    cache.set('a', 'alpha')
    cache.set('b', 'beta')
    expect(cache.get('a')).toBe('alpha')
    cache.set('c', 'gamma')
    expect(cache.get('b')).toBeUndefined()
    expect(cache.get('a')).toBe('alpha')
    expect(cache.get('c')).toBe('gamma')

    // TTL expiration
    clock += 500
    expect(cache.get('a')).toBeUndefined()
    expect(cache.get('c')).toBeUndefined()
    expect(cache.size).toBe(0)
    expect(cache.bytes).toBe(0)

    // Byte-size bound eviction and oversized item rejection
    cache.set('k1', 'x'.repeat(50))
    cache.set('k2', 'y'.repeat(50))
    expect(cache.bytes).toBeLessThanOrEqual(120)
    cache.set('huge', 'z'.repeat(200))
    expect(cache.get('huge')).toBeUndefined()

    // Single-flight deduplication with one waiter aborting while another completes
    let loaderCalls = 0
    let finishLoader!: () => void
    const loaderGate = new Promise<void>((resolve) => {
      finishLoader = resolve
    })
    const abortController = new AbortController()
    const loader = async (signal: AbortSignal) => {
      loaderCalls += 1
      await loaderGate
      expect(signal.aborted).toBe(false)
      return { value: 'shared', cache: true }
    }

    const abortedWaiter = cache.getOrFetch('sf', loader, { signal: abortController.signal })
    const liveWaiter = cache.getOrFetch('sf', loader)
    abortController.abort()
    await expect(abortedWaiter).rejects.toThrow()
    finishLoader()
    expect(await liveWaiter).toBe('shared')
    expect(loaderCalls).toBe(1)
    expect(cache.get('sf')).toBe('shared')
  })

  it('starts a fresh load for a caller arriving after every earlier waiter aborted', async () => {
    const cache = createOriginCache<string>({ maxEntries: 4, maxBytes: 1024, defaultTtlMs: 1000 })
    const releases: (() => void)[] = []
    let loaderCalls = 0
    const loader = (signal: AbortSignal) => {
      loaderCalls += 1
      return new Promise<{ value: string; cache: boolean }>((resolve) => {
        releases.push(() => resolve(signal.aborted ? { value: 'aborted', cache: false } : { value: 'fresh', cache: true }))
      })
    }

    const first = new AbortController()
    const abandoned = cache.getOrFetch('k', loader, { signal: first.signal })
    first.abort()
    await expect(abandoned).rejects.toThrow()

    const next = cache.getOrFetch('k', loader)
    await Promise.resolve()
    for (const release of releases) release()
    expect(await next).toBe('fresh')
    expect(loaderCalls).toBe(2)
  })

  it('aborts in-flight loads on reset so they cannot repopulate the cache', async () => {
    const cache = createOriginCache<string>({ maxEntries: 4, maxBytes: 1024, defaultTtlMs: 1000 })
    let release!: () => void
    let loaderSignal!: AbortSignal
    const pending = cache.getOrFetch('k', (signal) => {
      loaderSignal = signal
      return new Promise((resolve) => {
        release = () => resolve({ value: 'late', cache: true })
      })
    })
    await Promise.resolve()
    resetOriginCaches()
    expect(loaderSignal.aborted).toBe(true)
    release()
    await pending
    expect(cache.get('k')).toBeUndefined()
  })
})

