// Reader API (ported from Nihongo Rubi's Vercel function): DeepL's current list of target languages, using
// DEEPL_API_KEY. Cached by the CDN for a day.

import { FALLBACK_LANGUAGES } from '@/features/reader/lib/languages'

import { abortedResponse, createOriginCache } from '../cache'
import { type CachedDeepLResult, fetchDeepLJson, respondCachedDeepL } from '../deepl'
import { checkRateLimit, hasUnexpectedParams, type RateLimitRule } from '../rateLimit'

const CACHE_HEADERS = { 'Cache-Control': 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800' }
const ALLOWED_PARAMS = new Set<string>()
const LANGUAGES_LIMIT: RateLimitRule = {
  name: 'languages',
  windowMs: 60_000,
  maxRequests: 10,
  globalMaxRequests: 40,
}

type LanguagesPayload = { configured: true; languages: { code: string; name: string }[] }

const languagesCache = createOriginCache<CachedDeepLResult<LanguagesPayload>>({
  maxEntries: 4,
  maxBytes: 64 * 1024,
  defaultTtlMs: 86_400_000,
})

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

  if (request?.signal?.aborted) return abortedResponse()

  const limited = await checkRateLimit(request, LANGUAGES_LIMIT)
  if (limited) return limited

  if (request?.signal?.aborted) return abortedResponse()

  const cacheKey = key.endsWith(':fx') ? 'deepl-languages:free' : 'deepl-languages:pro'
  return respondCachedDeepL(
    languagesCache,
    cacheKey,
    async (upstreamSignal) => {
      const fetched = await fetchDeepLJson(key, '/v2/languages?type=target', {
        signal: upstreamSignal,
        mapError: () =>
          Response.json(
            { error: 'Could not load translation languages.', code: 'upstream_error', retryable: true },
            { status: 502 },
          ),
      })
      if (!fetched.ok) return fetched.result

      const list = fetched.data
      if (!Array.isArray(list)) {
        return {
          value: {
            ok: false,
            buildResponse: () =>
              Response.json(
                { error: 'Could not load translation languages.', code: 'empty_response', retryable: true },
                { status: 502 },
              ),
          },
          cache: false,
        }
      }

      return {
        value: {
          ok: true,
          body: {
            configured: true,
            languages: (list as { language: string; name: string }[]).map((l) => ({
              code: l.language.toUpperCase(),
              name: l.name,
            })),
          },
        },
        cache: true,
      }
    },
    { headers: CACHE_HEADERS, signal: request?.signal },
  )
}
