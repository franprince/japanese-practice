import { createHash } from 'node:crypto'
import { afterEach, describe, expect, it } from 'bun:test'
import {
  checkRateLimit,
  REDIS_COOLDOWN_BASE_MS,
  REDIS_COOLDOWN_MAX_MS,
  REDIS_FAILURE_THRESHOLD,
  REDIS_TIMEOUT_MS,
  resetRateLimiters,
  type RateLimitRule,
} from '../../../../app/api/reader/rateLimit'
import { vi } from './vi'

const TEST_RULE: RateLimitRule = {
  name: 'test-route',
  windowMs: 60_000,
  maxRequests: 2,
  globalMaxRequests: 10,
}

function stubRedisEnv() {
  vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://redis.example.test')
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'secret-token')
}

function makeRequest(signal?: AbortSignal): Request {
  return new Request('https://site.example/api/reader/translate?text=%E7%8C%AB', { signal })
}

/** Replaces AbortSignal.timeout with signals the test fires by hand, so no test waits on the real clock. */
function manualRedisTimeouts() {
  const controllers: AbortController[] = []
  const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
    const controller = new AbortController()
    controllers.push(controller)
    return controller.signal
  })
  const fire = () => controllers.at(-1)!.abort(new DOMException('The operation timed out.', 'TimeoutError'))
  return { timeout, fire }
}

const hangUntilAborted = (_input: string, init?: RequestInit) =>
  new Promise<Response>((_, reject) => {
    init?.signal?.addEventListener('abort', () => reject(init.signal!.reason), { once: true })
  })

const failure = () => Promise.resolve(new Response('bad gateway', { status: 502 }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  resetRateLimiters()
})

describe('rateLimit Redis circuit breaker, abort propagation, and EVALSHA', () => {
  it('opens the circuit breaker after REDIS_FAILURE_THRESHOLD consecutive Redis timeouts and then falls back immediately', async () => {
    stubRedisEnv()
    const { timeout, fire } = manualRedisTimeouts()
    let started!: () => void
    const fetch = vi.fn().mockImplementation((input: string, init?: RequestInit) => {
      started()
      return hangUntilAborted(input, init)
    })
    vi.stubGlobal('fetch', fetch)

    const results: Array<Response | null> = []
    for (let i = 0; i < REDIS_FAILURE_THRESHOLD; i += 1) {
      const fetchStarted = new Promise<void>((resolve) => { started = resolve })
      const pending = checkRateLimit(makeRequest(), TEST_RULE)
      await fetchStarted
      fire()
      results.push(await pending)
    }
    expect(REDIS_FAILURE_THRESHOLD).toBe(3)
    expect(REDIS_TIMEOUT_MS).toBe(1500)
    expect(timeout).toHaveBeenCalledWith(REDIS_TIMEOUT_MS)
    expect(fetch).toHaveBeenCalledTimes(REDIS_FAILURE_THRESHOLD)

    // The breaker is open: the next request never reaches Redis and resolves without waiting.
    results.push(await checkRateLimit(makeRequest(), TEST_RULE))
    expect(fetch).toHaveBeenCalledTimes(REDIS_FAILURE_THRESHOLD)

    // Each fallback used local memory, which still enforces maxRequests: 2 with the HTTP 429 contract.
    expect(results[0]).toBeNull()
    expect(results[1]).toBeNull()
    expect(results[2]?.status).toBe(429)
    expect(results[3]?.status).toBe(429)
    expect(Number(results[3]!.headers.get('retry-after'))).toBeGreaterThanOrEqual(1)
    expect(results[3]!.headers.get('cache-control')).toBe('no-store')
    expect(await results[3]!.json()).toEqual({
      error: 'Too many requests, please try again later',
      code: 'rate_limited',
    })
  })

  it('keeps the breaker closed after a single slow or failed call, and a success resets the count', async () => {
    stubRedisEnv()
    const { fire } = manualRedisTimeouts()
    const rule = { ...TEST_RULE, maxRequests: 100, globalMaxRequests: 100 }
    let started!: () => void
    const outcomes: Array<(input: string, init?: RequestInit) => Promise<Response>> = [
      (input, init) => { started(); return hangUntilAborted(input, init) },
      () => Promise.resolve(Response.json({ result: 0 })),
      failure,
      () => Promise.reject(new Error('ECONNRESET')),
      () => Promise.resolve(Response.json({ result: 0 })),
      failure,
      failure,
      () => Promise.resolve(Response.json({ result: 0 })),
    ]
    const fetch = vi.fn().mockImplementation((input: string, init?: RequestInit) => outcomes[fetch.mock.calls.length - 1]!(input, init))
    vi.stubGlobal('fetch', fetch)

    const fetchStarted = new Promise<void>((resolve) => { started = resolve })
    const slow = checkRateLimit(makeRequest(), rule)
    await fetchStarted
    fire()
    expect(await slow).toBeNull()

    for (let i = 1; i < outcomes.length; i += 1) {
      expect(await checkRateLimit(makeRequest(), rule)).toBeNull()
    }
    // Every call reached Redis: no run of failures got to REDIS_FAILURE_THRESHOLD.
    expect(fetch).toHaveBeenCalledTimes(outcomes.length)
  })

  it('returns immediately with zero Redis fetches for an already-aborted request', async () => {
    stubRedisEnv()
    const fetch = vi.fn().mockResolvedValue(Response.json({ result: 0 }))
    vi.stubGlobal('fetch', fetch)

    const controller = new AbortController()
    controller.abort()

    const start = performance.now()
    const res = await checkRateLimit(makeRequest(controller.signal), TEST_RULE)
    const elapsed = performance.now() - start

    expect(res?.status).toBe(499)
    expect(elapsed).toBeLessThan(50)
    expect(fetch).not.toHaveBeenCalled()

    // Circuit breaker remains closed for subsequent healthy requests.
    const next = await checkRateLimit(makeRequest(), TEST_RULE)
    expect(next).toBeNull()
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('aborts an in-flight Redis fetch promptly when request.signal aborts without tripping the circuit breaker', async () => {
    stubRedisEnv()
    let redisSignal: AbortSignal | undefined
    let fetchStarted!: () => void
    const fetchStartedPromise = new Promise<void>((resolve) => {
      fetchStarted = resolve
    })

    const fetch = vi.fn().mockImplementation((_input: string, init?: RequestInit) => {
      if (fetch.mock.calls.length === 1) {
        redisSignal = init?.signal ?? undefined
        fetchStarted()
        return new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
        })
      }
      return Promise.resolve(Response.json({ result: 0 }))
    })
    vi.stubGlobal('fetch', fetch)

    const controller = new AbortController()
    const start = performance.now()
    const pending = checkRateLimit(makeRequest(controller.signal), TEST_RULE)

    await fetchStartedPromise
    controller.abort()

    const res = await pending
    const elapsed = performance.now() - start

    expect(res?.status).toBe(499)
    expect(elapsed).toBeLessThan(REDIS_TIMEOUT_MS)
    expect(redisSignal?.aborted).toBe(true)

    // Client-initiated abort must not trip the breaker; next request still hits Redis.
    const next = await checkRateLimit(makeRequest(), TEST_RULE)
    expect(next).toBeNull()
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('allows only one half-open probe after cooldown and closes the breaker on probe success', async () => {
    stubRedisEnv()
    let now = 1_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)

    let resolveProbe!: (res: Response) => void
    const probeResponse = new Promise<Response>((resolve) => {
      resolveProbe = resolve
    })

    const fetch = vi.fn().mockImplementation(() => {
      const callNum = fetch.mock.calls.length
      if (callNum <= REDIS_FAILURE_THRESHOLD) return Promise.resolve(new Response('error', { status: 500 }))
      if (callNum === REDIS_FAILURE_THRESHOLD + 1) return probeResponse
      return Promise.resolve(Response.json({ result: 0 }))
    })
    vi.stubGlobal('fetch', fetch)
    const rule = { ...TEST_RULE, maxRequests: REDIS_FAILURE_THRESHOLD + 1 }

    // REDIS_FAILURE_THRESHOLD consecutive failures -> opens breaker for REDIS_COOLDOWN_BASE_MS.
    for (let i = 0; i < REDIS_FAILURE_THRESHOLD; i += 1) {
      expect(await checkRateLimit(makeRequest(), rule)).toBeNull()
    }
    expect(fetch).toHaveBeenCalledTimes(REDIS_FAILURE_THRESHOLD)

    // Before cooldown expires, Redis is skipped.
    now += REDIS_COOLDOWN_BASE_MS - 1
    expect(await checkRateLimit(makeRequest(), rule)).toBeNull()
    expect(fetch).toHaveBeenCalledTimes(REDIS_FAILURE_THRESHOLD)

    // Advance past cooldown -> fire two concurrent requests.
    now += 1
    const probePromise = checkRateLimit(makeRequest(), rule)
    const concurrentResult = await checkRateLimit(makeRequest(), rule)

    // Only one half-open probe hits Redis; concurrent caller immediately falls back to memory.
    expect(fetch).toHaveBeenCalledTimes(REDIS_FAILURE_THRESHOLD + 1)
    expect(concurrentResult?.status).toBe(429)

    // Probe succeeds -> breaker closes.
    resolveProbe(Response.json({ result: 0 }))
    expect(await probePromise).toBeNull()

    // Subsequent request hits Redis again.
    expect(await checkRateLimit(makeRequest(), rule)).toBeNull()
    expect(fetch).toHaveBeenCalledTimes(REDIS_FAILURE_THRESHOLD + 2)
  })

  it('reopens the breaker with exponentially backed-off cooldown capped at REDIS_COOLDOWN_MAX_MS on failed probes', async () => {
    stubRedisEnv()
    let now = 2_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)

    const fetch = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'))
    vi.stubGlobal('fetch', fetch)

    const expectedCooldowns = [
      REDIS_COOLDOWN_BASE_MS,
      Math.min(REDIS_COOLDOWN_MAX_MS, REDIS_COOLDOWN_BASE_MS * 2),
      Math.min(REDIS_COOLDOWN_MAX_MS, REDIS_COOLDOWN_BASE_MS * 4),
      REDIS_COOLDOWN_MAX_MS,
      REDIS_COOLDOWN_MAX_MS,
    ]

    const rule = { ...TEST_RULE, maxRequests: 100, globalMaxRequests: 100 }
    // The failures before the one that opens the breaker do not set a cooldown.
    for (let i = 1; i < REDIS_FAILURE_THRESHOLD; i += 1) {
      await checkRateLimit(makeRequest(), rule)
    }
    const before = REDIS_FAILURE_THRESHOLD - 1
    expect(fetch).toHaveBeenCalledTimes(before)

    for (let i = 0; i < expectedCooldowns.length; i += 1) {
      await checkRateLimit(makeRequest(), rule)
      expect(fetch).toHaveBeenCalledTimes(before + i + 1)

      const cooldown = expectedCooldowns[i]!
      now += cooldown - 1
      await checkRateLimit(makeRequest(), rule)
      expect(fetch).toHaveBeenCalledTimes(before + i + 1)

      now += 1
    }
  })

  it('releases the half-open probe slot without escalating cooldown if the probe is client-aborted', async () => {
    stubRedisEnv()
    let now = 3_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)

    let probeStarted!: () => void
    const probeStartedPromise = new Promise<void>((resolve) => {
      probeStarted = resolve
    })

    const fetch = vi.fn().mockImplementation((_input: string, init?: RequestInit) => {
      const callNum = fetch.mock.calls.length
      if (callNum <= REDIS_FAILURE_THRESHOLD) return failure()
      if (callNum === REDIS_FAILURE_THRESHOLD + 1) {
        probeStarted()
        return new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
        })
      }
      return Promise.resolve(Response.json({ result: 0 }))
    })
    vi.stubGlobal('fetch', fetch)

    // Open breaker.
    const rule = { ...TEST_RULE, maxRequests: 100, globalMaxRequests: 100 }
    for (let i = 0; i < REDIS_FAILURE_THRESHOLD; i += 1) await checkRateLimit(makeRequest(), rule)
    expect(fetch).toHaveBeenCalledTimes(REDIS_FAILURE_THRESHOLD)

    // Advance past cooldown and abort the half-open probe from the client side.
    now += REDIS_COOLDOWN_BASE_MS
    const controller = new AbortController()
    const abortedProbe = checkRateLimit(makeRequest(controller.signal), rule)
    await probeStartedPromise
    controller.abort()
    expect((await abortedProbe)?.status).toBe(499)
    expect(fetch).toHaveBeenCalledTimes(REDIS_FAILURE_THRESHOLD + 1)

    // Next request at the same timestamp can probe immediately and close the breaker.
    expect(await checkRateLimit(makeRequest(), rule)).toBeNull()
    expect(fetch).toHaveBeenCalledTimes(REDIS_FAILURE_THRESHOLD + 2)
  })

  it('sends compact EVALSHA by default and retries once with EVAL on NOSCRIPT errors', async () => {
    stubRedisEnv()
    const payloads: string[] = []
    const fetch = vi.fn().mockImplementation((_input: string, init?: RequestInit) => {
      const body = String(init?.body ?? '')
      payloads.push(body)
      const cmd = JSON.parse(body) as unknown[]
      if (cmd[0] === 'EVALSHA' && payloads.length === 1) {
        // Real Upstash REST returns HTTP 400 on NOSCRIPT.
        return Promise.resolve(
          Response.json({ error: 'NOSCRIPT No matching script. Please use EVAL.' }, { status: 400 }),
        )
      }
      if (cmd[0] === 'EVALSHA' && payloads.length === 3) {
        // Also handle HTTP 200 NOSCRIPT responses.
        return Promise.resolve(
          Response.json({ error: 'NOSCRIPT No matching script. Please use EVAL.' }, { status: 200 }),
        )
      }
      return Promise.resolve(Response.json({ result: 0 }))
    })
    vi.stubGlobal('fetch', fetch)

    // First call: EVALSHA -> HTTP 400 NOSCRIPT -> EVAL -> success.
    expect(await checkRateLimit(makeRequest(), TEST_RULE)).toBeNull()
    expect(fetch).toHaveBeenCalledTimes(2)

    const evalShaCmd = JSON.parse(payloads[0]!) as unknown[]
    const evalCmd = JSON.parse(payloads[1]!) as unknown[]
    expect(evalShaCmd[0]).toBe('EVALSHA')
    expect(evalCmd[0]).toBe('EVAL')
    expect(typeof evalShaCmd[1]).toBe('string')
    expect(typeof evalCmd[1]).toBe('string')
    expect(evalShaCmd[1]).toBe(createHash('sha1').update(evalCmd[1] as string).digest('hex'))
    expect(payloads[0]!.length).toBeLessThan(250)
    expect(payloads[1]!.length).toBeGreaterThan(800)

    // Second call: EVALSHA -> HTTP 200 NOSCRIPT -> EVAL -> success.
    expect(await checkRateLimit(makeRequest(), TEST_RULE)).toBeNull()
    expect(fetch).toHaveBeenCalledTimes(4)

    // Third call: cached EVALSHA succeeds directly in one request.
    expect(await checkRateLimit(makeRequest(), TEST_RULE)).toBeNull()
    expect(fetch).toHaveBeenCalledTimes(5)
    expect((JSON.parse(payloads[4]!) as unknown[])[0]).toBe('EVALSHA')
  })

  it('preserves the HTTP 429 response contract when Redis rejects a request and resets breaker state in resetRateLimiters', async () => {
    stubRedisEnv()
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ result: 4200 }))
      .mockRejectedValueOnce(new Error('network down'))
      .mockRejectedValueOnce(new Error('network down'))
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(Response.json({ result: 0 }))
    vi.stubGlobal('fetch', fetch)
    const rule = { ...TEST_RULE, maxRequests: 100, globalMaxRequests: 100 }

    const limited = await checkRateLimit(makeRequest(), TEST_RULE)
    expect(limited?.status).toBe(429)
    expect(limited?.headers.get('retry-after')).toBe('5')
    expect(limited?.headers.get('cache-control')).toBe('no-store')
    expect(await limited?.json()).toEqual({
      error: 'Too many requests, please try again later',
      code: 'rate_limited',
    })

    // Trip the breaker, then verify resetRateLimiters clears it.
    for (let i = 0; i < REDIS_FAILURE_THRESHOLD; i += 1) {
      expect(await checkRateLimit(makeRequest(), rule)).toBeNull()
    }
    expect(await checkRateLimit(makeRequest(), rule)).toBeNull()
    expect(fetch).toHaveBeenCalledTimes(1 + REDIS_FAILURE_THRESHOLD)

    resetRateLimiters()

    expect(await checkRateLimit(makeRequest(), rule)).toBeNull()
    expect(fetch).toHaveBeenCalledTimes(2 + REDIS_FAILURE_THRESHOLD)
  })
})
