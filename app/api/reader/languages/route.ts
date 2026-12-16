// Reader API (ported from Nihongo Rubi's Vercel function): DeepL's current list of target languages, using
// DEEPL_API_KEY. Cached by the CDN for a day.

import { fetchDeepL, unreachable } from '../deepl'
import { checkRateLimit, hasUnexpectedParams, type RateLimitRule } from '../rateLimit'

const ALLOWED_PARAMS = new Set<string>()
const LANGUAGES_LIMIT: RateLimitRule = {
  name: 'languages',
  windowMs: 60_000,
  maxRequests: 10,
  globalMaxRequests: 40,
}

export async function GET(request?: Request): Promise<Response> {
  const key = process.env.DEEPL_API_KEY
  if (!key) return Response.json({ error: 'DeepL is not configured' }, { status: 501 })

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
  if (!res.ok) return Response.json({ error: `DeepL answered ${res.status}` }, { status: 502 })

  const list: unknown = await res.json().catch(() => undefined)
  if (!Array.isArray(list)) return Response.json({ error: 'DeepL sent no languages' }, { status: 502 })
  return Response.json(
    { languages: (list as { language: string; name: string }[]).map((l) => ({ code: l.language.toUpperCase(), name: l.name })) },
    { headers: { 'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800' } },
  )
}
