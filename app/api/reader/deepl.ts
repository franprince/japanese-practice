// What the DeepL routes share: the host for the key's plan, the auth header, and a time limit, so a slow DeepL
// cannot hold a function open until the platform kills it.

const TIMEOUT_MS = 10_000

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
