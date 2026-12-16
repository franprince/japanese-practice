// Reader API (ported from Nihongo Rubi's Vercel function): DeepL's current list of target languages, using
// DEEPL_API_KEY. Cached by the CDN for a day.

import { FALLBACK_LANGUAGES } from '@/features/reader/lib/languages'

import { fetchDeepL, unreachable } from '../deepl'

const CACHE_HEADERS = { 'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800' }

export async function GET(): Promise<Response> {
  const key = process.env.DEEPL_API_KEY
  if (!key) {
    return Response.json(
      { configured: false, languages: FALLBACK_LANGUAGES },
      { headers: CACHE_HEADERS },
    )
  }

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
