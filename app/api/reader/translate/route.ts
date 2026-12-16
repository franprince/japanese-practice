// Reader API (ported from Nihongo Rubi's Vercel function): Japanese → another language (?to=ES, default EN-US) with DeepL, using the DEEPL_API_KEY
// environment variable so the key never reaches the browser. It only takes
// short Japanese text, and identical requests are served from Vercel's cache,
// to keep strangers from spending the monthly quota.

import { alignTranslation } from '@/features/reader/lib/translationAlignment'
import type { TranslationErrorCode, TranslationGroup } from '@/features/reader/lib/translationTypes'

import { fetchDeepL, unreachable } from '../deepl'
import { checkRateLimit, hasUnexpectedParams, type RateLimitRule } from '../rateLimit'

const MAX_CHARS = 1000
const JAPANESE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u
const JAPANESE_CHAR = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々〆ヶー]/gu
const NON_WHITESPACE = /\S/gu
const MIN_JAPANESE_RATIO = 0.15
// DeepL target codes: ES, PT-BR, ZH-HANS, ES-419…
const TARGET = /^(?!JA)[A-Z]{2}(-[A-Z0-9]{2,4})?$/
const ALLOWED_PARAMS = new Set(['text', 'to', 'format', 'v'])
const ALLOWED_VERSIONS = new Set(['2', '5'])
const TRANSLATE_LIMIT: RateLimitRule = {
  name: 'translate',
  windowMs: 60_000,
  maxRequests: 15,
  globalMaxRequests: 60,
  maxCost: 8_000,
  globalMaxCost: 30_000,
}

function hasEnoughJapanese(text: string): boolean {
  if (!JAPANESE.test(text)) return false
  const nonWhitespace = text.match(NON_WHITESPACE)?.length ?? 0
  if (nonWhitespace === 0) return false
  const japanese = text.match(JAPANESE_CHAR)?.length ?? 0
  return japanese / nonWhitespace >= MIN_JAPANESE_RATIO
}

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

  const limited = await checkRateLimit(request, TRANSLATE_LIMIT, charCount)
  if (limited) return limited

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
    })
  } catch (error) {
    return unreachable(error)
  }
  if (!res.ok) return mapDeepLError(res.status)

  const data = await res.json().catch(() => undefined)
  const rawTranslations: unknown = data?.translations

  if (splitByStanza) {
    if (!Array.isArray(rawTranslations) || rawTranslations.length !== stanzas.length) {
      return errorResponse('No translation was returned. Please try again.', 'empty_response', 502, true)
    }
    const translatedStanzas = rawTranslations.map((entry: { text?: unknown }) => entry?.text)
    if (translatedStanzas.some((entry): entry is undefined => typeof entry !== 'string' || !entry.trim())) {
      return errorResponse('No translation was returned. Please try again.', 'empty_response', 502, true)
    }
    const result = alignStanzaTranslations(lines, stanzas, translatedStanzas as string[])
    return Response.json(
      result,
      { headers: { 'Cache-Control': 'public, s-maxage=2592000, stale-while-revalidate=604800' } },
    )
  }

  const translated = Array.isArray(rawTranslations) ? rawTranslations[0]?.text : undefined
  if (typeof translated !== 'string' || !translated.trim()) {
    return errorResponse('No translation was returned. Please try again.', 'empty_response', 502, true)
  }
  const result = paired ? alignTranslation(lines, translated) : { text: translated }
  return Response.json(
    result,
    { headers: { 'Cache-Control': 'public, s-maxage=2592000, stale-while-revalidate=604800' } },
  )
}
