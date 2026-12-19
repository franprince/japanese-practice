// What the DeepL routes share: the host for the key's plan, the auth header, and a time limit, so a slow DeepL
// cannot hold a function open until the platform kills it.

import { abortedResponse, type CacheLoadResult, type OriginCache } from './cache'

const TIMEOUT_MS = 10_000

export type CachedDeepLResult<T> =
  | { ok: true; body: T }
  | { ok: false; buildResponse: () => Response }

/** Calls DeepL with `key`. Rejects when DeepL is unreachable or takes longer than TIMEOUT_MS; see `unreachable`. */
export function fetchDeepL(key: string, path: string, init: RequestInit = {}): Promise<Response> {
  // Free-plan keys end in ":fx" and use their own host.
  const host = key.endsWith(':fx') ? 'https://api-free.deepl.com' : 'https://api.deepl.com'
  const timeout = AbortSignal.timeout(TIMEOUT_MS)
  const signal = init.signal ? AbortSignal.any([timeout, init.signal]) : timeout
  return fetch(`${host}${path}`, {
    ...init,
    headers: { Authorization: `DeepL-Auth-Key ${key}`, ...(init.headers as Record<string, string> | undefined) },
    signal,
  })
}

/** The answer for a `fetchDeepL` that rejected. */
export function unreachable(error: unknown): Response {
  return error instanceof Error && error.name === 'TimeoutError'
    ? Response.json(
        { error: 'Translation timed out. Please try again.', code: 'timeout', retryable: true },
        { status: 504 },
      )
    : Response.json(
        { error: 'Could not reach the translation service. Please try again.', code: 'unreachable', retryable: true },
        { status: 502 },
      )
}

export type FetchDeepLJsonResult =
  | { ok: true; data: unknown }
  | { ok: false; result: CacheLoadResult<CachedDeepLResult<never>> }

/** Fetches JSON from DeepL with shared abort, unreachable, and non-OK status handling. */
export async function fetchDeepLJson(
  key: string,
  path: string,
  options: {
    init?: Omit<RequestInit, 'signal'>
    signal: AbortSignal
    mapError: (status: number) => Response
  },
): Promise<FetchDeepLJsonResult> {
  const { init, signal, mapError } = options
  let res: Response
  try {
    res = await fetchDeepL(key, path, { ...init, signal })
  } catch (error) {
    if (signal.aborted) {
      return { ok: false, result: { value: { ok: false, buildResponse: abortedResponse }, cache: false } }
    }
    return { ok: false, result: { value: { ok: false, buildResponse: () => unreachable(error) }, cache: false } }
  }
  if (signal.aborted) {
    return { ok: false, result: { value: { ok: false, buildResponse: abortedResponse }, cache: false } }
  }
  if (!res.ok) {
    const status = res.status
    return { ok: false, result: { value: { ok: false, buildResponse: () => mapError(status) }, cache: false } }
  }

  const data: unknown = await res.json().catch(() => undefined)
  if (signal.aborted) {
    return { ok: false, result: { value: { ok: false, buildResponse: abortedResponse }, cache: false } }
  }
  return { ok: true, data }
}

/** Runs a cached DeepL lookup and converts its outcome into an HTTP response, returning `no-store` on abort. */
export async function respondCachedDeepL<T>(
  cache: OriginCache<CachedDeepLResult<T>>,
  cacheKey: string,
  loader: (upstreamSignal: AbortSignal) => Promise<CacheLoadResult<CachedDeepLResult<T>>>,
  options: {
    headers: HeadersInit
    signal?: AbortSignal
  },
): Promise<Response> {
  const { headers, signal } = options
  let result: CachedDeepLResult<T>
  try {
    result = await cache.getOrFetch(cacheKey, loader, { signal })
  } catch (error) {
    if (signal?.aborted) return abortedResponse()
    throw error
  }

  if (!result.ok) return result.buildResponse()
  return Response.json(result.body, { headers })
}
