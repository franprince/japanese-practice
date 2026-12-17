import { hasEnoughJapanese } from '@/features/reader/lib/translationInput'
// Reader API (ported from Nihongo Rubi's Vercel function): Japanese → another language (?to=ES, default EN-US) with DeepL, using the DEEPL_API_KEY
// environment variable so the key never reaches the browser. It only takes
// short Japanese text, and identical requests are served from Vercel's cache,
// to keep strangers from spending the monthly quota.

import { alignTranslation } from '@/features/reader/lib/translationAlignment'
import type { TranslationErrorCode, TranslationGroup } from '@/features/reader/lib/translationTypes'

import { createOriginCache } from '../cache'
import { fetchDeepL, unreachable } from '../deepl'
import { checkRateLimit, hasUnexpectedParams, type RateLimitRule } from '../rateLimit'

const MAX_CHARS = 1000
// DeepL target codes: ES, PT-BR, ZH-HANS, ES-419…
const TARGET = /^(?!JA)[A-Z]{2}(-[A-Z0-9]{2,4})?$/
const ALLOWED_PARAMS = new Set(['text', 'to', 'format', 'v'])
const ALLOWED_VERSIONS = new Set(['2', '5'])
const CACHE_HEADERS = { 'Cache-Control': 'public, max-age=86400, s-maxage=2592000, stale-while-revalidate=604800' }
const TRANSLATE_LIMIT: RateLimitRule = {
  name: 'translate',
  windowMs: 60_000,
  maxRequests: 15,
  globalMaxRequests: 60,
  maxCost: 8_000,
  globalMaxCost: 30_000,
}

type TranslatePayload = { text: string; groups?: TranslationGroup[] }
type TranslateResult = { ok: true; body: TranslatePayload } | { ok: false; buildResponse: () => Response }

const translateCache = createOriginCache<TranslateResult>({
  maxEntries: 500,
  maxBytes: 4 * 1024 * 1024,
  defaultTtlMs: 86_400_000,
})

const abortedResponse = () => Response.json({}, { headers: { 'Cache-Control': 'no-store' } })

function errorResponse(error: string, code: TranslationErrorCode, status: number, retryable: boolean): Response {
  return Response.json({ error, code, retryable }, { status })
}

function mapDeepLError(status: number): Response {
  if (status === 456) {
    return errorResponse('The monthly translation limit has been reached.', 'quota_exceeded', 502, false)
  }
  if (status === 429) {
    return errorResponse('Too many translation requests right now. Please try again in a moment.', 'rate_limited', 429, true)
  }
  if (status === 403) {
    return errorResponse('Automatic translation is temporarily unavailable.', 'auth_failed', 502, false)
  }
  if (status === 400) {
    return errorResponse('That target language is not supported.', 'unsupported_language', 502, false)
  }
  return errorResponse('The translation service returned an error. Please try again.', 'upstream_error', 502, true)
}

interface StanzaBlock {
  start: number
  lines: string[]
  text: string
}

function splitStanzas(lines: string[]): StanzaBlock[] {
  const stanzas: StanzaBlock[] = []
  let start = -1
  let current: string[] = []

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!
    if (line.trim()) {
      if (start === -1) start = i
      current.push(line)
    } else if (start !== -1) {
      stanzas.push({ start, lines: current, text: current.join('\n') })
      start = -1
      current = []
    }
  }
  if (start !== -1) {
    stanzas.push({ start, lines: current, text: current.join('\n') })
  }
  return stanzas
}

function alignStanzaTranslations(lines: string[], stanzas: StanzaBlock[], translations: string[]): {
  text: string
  groups: TranslationGroup[]
} {
  const groups: TranslationGroup[] = []
  let cursor = 0

  for (let i = 0; i < stanzas.length; i += 1) {
    const stanza = stanzas[i]!
    const translated = translations[i]!
    while (cursor < stanza.start) {
      groups.push({ start: cursor, end: cursor, text: '' })
      cursor += 1
    }
    const aligned = alignTranslation(stanza.lines, translated)
    for (const group of aligned.groups) {
      groups.push({
        start: stanza.start + group.start,
        end: stanza.start + group.end,
        text: group.text,
      })
    }
    cursor = stanza.start + stanza.lines.length
  }

  while (cursor < lines.length) {
    groups.push({ start: cursor, end: cursor, text: '' })
    cursor += 1
  }

  return {
    text: translations.join('\n\n'),
    groups,
  }
}

export async function GET(request: Request): Promise<Response> {
  const key = process.env.DEEPL_API_KEY
  if (!key) return errorResponse('Automatic translation is unavailable here.', 'unconfigured', 501, false)

  const params = new URL(request.url).searchParams
  if (hasUnexpectedParams(params, ALLOWED_PARAMS)) {
    return Response.json({ error: 'Unexpected query parameters' }, { status: 400 })
  }

  const version = params.get('v')
  if (version !== null && !ALLOWED_VERSIONS.has(version)) {
    return Response.json({ error: 'Unsupported version parameter' }, { status: 400 })
  }

  const format = params.get('format')
  if (format !== null && format !== 'lines') {
    return Response.json({ error: 'Unsupported format parameter' }, { status: 400 })
  }

  const paired = format === 'lines'
  const raw = params.get('text') ?? ''
  const text = paired ? raw : raw.trim()
  const rawTo = params.get('to')
  const to = rawTo === null ? 'EN-US' : rawTo.toUpperCase()
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const charCount = [...text].length
  if (!text.trim() || charCount > MAX_CHARS || !hasEnoughJapanese(text)) {
    return errorResponse(`Send up to ${MAX_CHARS} characters of Japanese text.`, 'invalid_input', 400, false)
  }
  if (!TARGET.test(to)) return errorResponse('That target language is not supported.', 'unsupported_language', 400, false)

  if (request.signal.aborted) return abortedResponse()

  const limited = await checkRateLimit(request, TRANSLATE_LIMIT, charCount)
  if (limited) return limited

  if (request.signal.aborted) return abortedResponse()

  const cacheKey = `${version ?? ''}\0${paired ? 'lines' : 'text'}\0${to}\0${text}`
  let outcome: TranslateResult
  try {
    outcome = await translateCache.getOrFetch(
      cacheKey,
      async (upstreamSignal) => {
        const stanzas = paired ? splitStanzas(lines) : []
        const splitByStanza = paired && stanzas.length > 1
        const payloadTexts = splitByStanza ? stanzas.map((stanza) => stanza.text) : [text]

        let res: Response
        try {
          res = await fetchDeepL(key, '/v2/translate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: payloadTexts,
              source_lang: 'JA',
              target_lang: to,
              // Lyric line breaks can divide one sentence; preserve them without isolating each phrase.
              split_sentences: 'nonewlines',
              preserve_formatting: true,
            }),
            signal: upstreamSignal,
          })
        } catch (error) {
          if (upstreamSignal.aborted) {
            return { value: { ok: false, buildResponse: abortedResponse }, cache: false }
          }
          return { value: { ok: false, buildResponse: () => unreachable(error) }, cache: false }
        }
        if (upstreamSignal.aborted) {
          return { value: { ok: false, buildResponse: abortedResponse }, cache: false }
        }
        if (!res.ok) {
          const status = res.status
          return { value: { ok: false, buildResponse: () => mapDeepLError(status) }, cache: false }
        }

        const data = await res.json().catch(() => undefined)
        if (upstreamSignal.aborted) {
          return { value: { ok: false, buildResponse: abortedResponse }, cache: false }
        }
        const rawTranslations: unknown = data?.translations

        if (splitByStanza) {
          if (!Array.isArray(rawTranslations) || rawTranslations.length !== stanzas.length) {
            return {
              value: {
                ok: false,
                buildResponse: () => errorResponse('No translation was returned. Please try again.', 'empty_response', 502, true),
              },
              cache: false,
            }
          }
          const translatedStanzas = rawTranslations.map((entry: { text?: unknown }) => entry?.text)
          if (translatedStanzas.some((entry): entry is undefined => typeof entry !== 'string' || !entry.trim())) {
            return {
              value: {
                ok: false,
                buildResponse: () => errorResponse('No translation was returned. Please try again.', 'empty_response', 502, true),
              },
              cache: false,
            }
          }
          const result = alignStanzaTranslations(lines, stanzas, translatedStanzas as string[])
          return { value: { ok: true, body: result }, cache: true }
        }

        const translated = Array.isArray(rawTranslations) ? rawTranslations[0]?.text : undefined
        if (typeof translated !== 'string' || !translated.trim()) {
          return {
            value: {
              ok: false,
              buildResponse: () => errorResponse('No translation was returned. Please try again.', 'empty_response', 502, true),
            },
            cache: false,
          }
        }
        const result = paired ? alignTranslation(lines, translated) : { text: translated }
        return { value: { ok: true, body: result }, cache: true }
      },
      { signal: request.signal },
    )
  } catch (error) {
    if (request.signal.aborted) return abortedResponse()
    throw error
  }

  if (!outcome.ok) return outcome.buildResponse()
  return Response.json(outcome.body, { headers: CACHE_HEADERS })
}
