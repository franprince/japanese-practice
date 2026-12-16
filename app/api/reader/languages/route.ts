// Reader API (ported from Nihongo Rubi's Vercel function): DeepL's current list of target languages, using
// DEEPL_API_KEY. Cached by the CDN for a day.

import { FALLBACK_LANGUAGES } from '@/features/reader/lib/languages'

import { fetchDeepL, unreachable } from '../deepl'
import { checkRateLimit, hasUnexpectedParams, type RateLimitRule } from '../rateLimit'

const CACHE_HEADERS = { 'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800' }
const ALLOWED_PARAMS = new Set<string>()
const LANGUAGES_LIMIT: RateLimitRule = {
  name: 'languages',
  windowMs: 60_000,
  maxRequests: 10,
  globalMaxRequests: 40,
}

export async function GET(request?: Request): Promise<Response> {
  const key = process.env.DEEPL_API_KEY
  if (!key) {
    return Response.json(
      { configured: false, languages: FALLBACK_LANGUAGES },
      { headers: CACHE_HEADERS },
    )
  }

  if (request && hasUnexpectedParams(new URL(request.url).searchParams, ALLOWED_PARAMS)) {
    return Response.json({ error: 'Unexpected query parameters' }, { status: 400 })
  }

  const limited = await checkRateLimit(request, LANGUAGES_LIMIT)
  if (limited) return limited

  let res: Response
  try {
    res = await fetchDeepL(key, '/v2/languages?type=target')
  } catch (error) {
    return unreachable(error)
  }
  if (!res.ok) return Response.json({ error: 'Could not load translation languages.', code: 'upstream_error', retryable: true }, { status: 502 })

  const list: unknown = await res.json().catch(() => undefined)
  if (!Array.isArray(list)) return Response.json({ error: 'Could not load translation languages.', code: 'empty_response', retryable: true }, { status: 502 })
  return Response.json(
    {
      configured: true,
      languages: (list as { language: string; name: string }[]).map((l) => ({ code: l.language.toUpperCase(), name: l.name })),
    },
    { headers: CACHE_HEADERS },
  )
}
