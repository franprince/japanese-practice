// Reader API (ported from Nihongo Rubi's Vercel function): Japanese → another language (?to=ES, default EN-US) with DeepL, using the DEEPL_API_KEY
// environment variable so the key never reaches the browser. It only takes
// short Japanese text, and identical requests are served from Vercel's cache,
// to keep strangers from spending the monthly quota.

import { alignTranslation } from '@/features/reader/lib/translationAlignment'
import type { TranslationGroup } from '@/features/reader/lib/translationTypes'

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
  if (!key) return Response.json({ error: 'DeepL is not configured' }, { status: 501 })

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
    return Response.json({ error: `Send up to ${MAX_CHARS} characters of Japanese text` }, { status: 400 })
  }
  if (!TARGET.test(to)) return Response.json({ error: `Unknown target language ${to}` }, { status: 400 })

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
  if (!res.ok) {
    const error =
      res.status === 456 ? 'the DeepL monthly quota is used up'
      : res.status === 429 ? 'too many requests to DeepL'
      : res.status === 403 ? 'DeepL rejected the API key'
      : res.status === 400 ? `DeepL can't translate into ${to}`
      : `DeepL answered ${res.status}`
    return Response.json({ error }, { status: res.status === 429 ? 429 : 502 })
  }

  const data = await res.json().catch(() => undefined)
  const rawTranslations: unknown = data?.translations

  if (splitByStanza) {
    if (!Array.isArray(rawTranslations) || rawTranslations.length !== stanzas.length) {
      return Response.json({ error: 'DeepL sent no translation' }, { status: 502 })
    }
    const translatedStanzas = rawTranslations.map((entry: { text?: unknown }) => entry?.text)
    if (translatedStanzas.some((entry): entry is undefined => typeof entry !== 'string' || !entry.trim())) {
      return Response.json({ error: 'DeepL sent no translation' }, { status: 502 })
    }
    const result = alignStanzaTranslations(lines, stanzas, translatedStanzas as string[])
    return Response.json(
      result,
      { headers: { 'Cache-Control': 'public, s-maxage=2592000, stale-while-revalidate=604800' } },
    )
  }

  const translated = Array.isArray(rawTranslations) ? rawTranslations[0]?.text : undefined
  if (typeof translated !== 'string' || !translated.trim()) {
    return Response.json({ error: 'DeepL sent no translation' }, { status: 502 })
  }
  const result = paired ? alignTranslation(lines, translated) : { text: translated }
  return Response.json(
    result,
    { headers: { 'Cache-Control': 'public, s-maxage=2592000, stale-while-revalidate=604800' } },
  )
}
