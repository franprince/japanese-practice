// Japanese → the chosen language (DeepL codes, see languages.ts), through our Vercel function
// (app/api/reader/translate, which holds the DeepL key). Long text is sent in
// sentence-sized chunks and results are cached.

import { hasEnoughJapanese } from './translationInput'
import { ENGLISH } from './languages'
import { alignTranslation } from './translationAlignment'
import type { TranslationErrorCode, TranslationGroup } from './translationTypes'

export type Provider = 'DeepL'
export type Translated = { text: string; provider: Provider; lines?: string[]; groups?: TranslationGroup[] }
type Passage = Omit<Translated, 'provider'>

const TRANSLATION_ERROR_CODES = new Set<TranslationErrorCode>([
  'unconfigured',
  'invalid_input',
  'unsupported_language',
  'quota_exceeded',
  'rate_limited',
  'auth_failed',
  'timeout',
  'unreachable',
  'upstream_error',
  'empty_response',
])

function parseTranslationErrorCode(value: unknown): TranslationErrorCode | undefined {
  return typeof value === 'string' && TRANSLATION_ERROR_CODES.has(value as TranslationErrorCode)
    ? (value as TranslationErrorCode)
    : undefined
}

export class TranslationError extends Error {
  readonly code?: TranslationErrorCode
  readonly retryable: boolean

  constructor(message: string, code?: TranslationErrorCode, retryable = true) {
    super(message)
    this.name = 'TranslationError'
    this.code = code
    this.retryable = retryable
  }
}

// The DeepL function takes 1,000 characters (at most 2,400 bytes) per request.
const MAX_BYTES = 2400
const MAX_CHARS = 1000
const MAX_CONCURRENCY = 3
const encoder = new TextEncoder()
const bytes = (s: string) => encoder.encode(s).length
const chars = (s: string) => [...s].length

/** Prefer complete lyric lines, then sentence ends, commas and finally anywhere under `maxBytes`. */
export function chunk(text: string, maxBytes = 500, maxChars = Infinity): string[] {
  const out: string[] = []
  const push = (piece: string, separators: RegExp[]) => {
    if (!piece.trim()) return
    if (bytes(piece) <= maxBytes && [...piece].length <= maxChars) return void out.push(piece.trim())
    const [sep, ...rest] = separators
    const parts = sep ? piece.split(sep) : [...piece]
    let current = ''
    for (const p of parts) {
      if ((bytes(current + p) > maxBytes || [...current + p].length > maxChars) && current) {
        push(current, rest)
        current = ''
      }
      current += p
    }
    push(current, rest)
  }
  push(text, [/(?<=\n)/, /(?<=[。！？!?])/, /(?<=[、，,])/, /(?<=\s)/])
  return out
}

async function viaDeepL(q: string, to: string, signal?: AbortSignal, paired = false): Promise<Passage> {
  // Older paired responses contain XML-induced word/line shifts or groups merged by lyric punctuation.
  const query = new URLSearchParams({ text: q, to, v: paired ? '5' : '2' })
  if (paired) query.set('format', 'lines')
  let res: Response
  try {
    res = await fetch(`/api/reader/translate?${query}`, { signal })
  } catch (err) {
    if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) throw err
    throw new TranslationError('Could not reach the translation service. Please try again.', 'unreachable', true)
  }
  // No function here (GitHub Pages, vite dev) comes back as an HTML page.
  if (!res.headers.get('content-type')?.includes('json')) {
    throw new TranslationError("The translation service isn't available.", 'unconfigured', false)
  }
  const data = await res.json().catch(() => undefined)
  if (!res.ok || typeof data?.text !== 'string') {
    const code: TranslationErrorCode =
      parseTranslationErrorCode(data?.code) ?? (res.status === 429 ? 'rate_limited' : 'upstream_error')
    const retryable =
      typeof data?.retryable === 'boolean'
        ? data.retryable
        : res.status === 429 || res.status >= 500
    const message =
      typeof data?.error === 'string' && data.error.trim()
        ? data.error
        : 'The translation service returned an error. Please try again.'
    throw new TranslationError(message, code, retryable)
  }
  const groups = data.groups
  if (groups !== undefined && (!Array.isArray(groups) || !groups.length || groups.some((group, i) =>
    !Number.isInteger(group.start) || !Number.isInteger(group.end) || group.start < 0 ||
    group.end < group.start || typeof group.text !== 'string' ||
    group.start !== (i ? groups[i - 1].end + 1 : 0)) || groups.at(-1).end !== q.split('\n').length - 1)) {
    throw new Error('invalid lyric groups')
  }
  if (groups && groups.map((group: TranslationGroup) => group.text).join('').replace(/\s/gu, '') !==
    data.text.replace(/\s/gu, '')) {
    throw new Error('incomplete lyric groups')
  }
  return { text: data.text, ...(groups ? { groups } : {}) }
}

const TRANSLATE_SESSION_KEY = 'reader-cache-translations'
const MAX_CACHE_ENTRIES = 100
const MAX_CACHE_BYTES = 512 * 1024

const cache = new Map<string, Translated>()
let cacheHydrated = false

function getSessionStorage(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage
  } catch {
    return null
  }
}

function isTranslated(value: unknown): value is Translated {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  if (typeof record.text !== 'string' || record.provider !== 'DeepL') return false
  if (record.lines !== undefined && (!Array.isArray(record.lines) || !record.lines.every((l) => typeof l === 'string'))) {
    return false
  }
  if (
    record.groups !== undefined &&
    (!Array.isArray(record.groups) ||
      !record.groups.every(
        (g) =>
          Boolean(g) &&
          typeof g === 'object' &&
          Number.isInteger((g as Record<string, unknown>).start) &&
          Number.isInteger((g as Record<string, unknown>).end) &&
          typeof (g as Record<string, unknown>).text === 'string',
      ))
  ) {
    return false
  }
  return true
}

function hydrateCache(): void {
  if (cacheHydrated) return
  cacheHydrated = true
  const storage = getSessionStorage()
  if (!storage) return
  try {
    const raw = storage.getItem(TRANSLATE_SESSION_KEY)
    if (!raw) return
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) {
      storage.removeItem(TRANSLATE_SESSION_KEY)
      return
    }
    for (const item of parsed) {
      if (!Array.isArray(item) || item.length !== 2) continue
      const [key, value] = item as [unknown, unknown]
      if (typeof key !== 'string' || !isTranslated(value)) continue
      cache.set(key, value)
    }
    enforceCacheBounds()
  } catch {
    // Ignore corrupted or restricted sessionStorage.
  }
}

function enforceCacheBounds(): string {
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value
    if (oldest === undefined) break
    cache.delete(oldest)
  }
  let serialized = JSON.stringify([...cache.entries()])
  while (cache.size > 0 && bytes(serialized) > MAX_CACHE_BYTES) {
    const oldest = cache.keys().next().value
    if (oldest === undefined) break
    cache.delete(oldest)
    serialized = JSON.stringify([...cache.entries()])
  }
  return serialized
}

function persistCache(): void {
  const serialized = enforceCacheBounds()
  const storage = getSessionStorage()
  if (!storage) return
  try {
    storage.setItem(TRANSLATE_SESSION_KEY, serialized)
  } catch {
    // Evict older entries on QuotaExceededError while keeping in-memory cache intact.
    while (cache.size > 1) {
      const oldest = cache.keys().next().value
      if (oldest === undefined) break
      cache.delete(oldest)
      try {
        storage.setItem(TRANSLATE_SESSION_KEY, JSON.stringify([...cache.entries()]))
        return
      } catch {
        // Continue evicting.
      }
    }
  }
}

function readCachedTranslation(key: string): Translated | undefined {
  hydrateCache()
  const cached = cache.get(key)
  if (!cached) return undefined
  // Promote to most-recently-used.
  cache.delete(key)
  cache.set(key, cached)
  return cached
}

function writeCachedTranslation(key: string, value: Translated): void {
  hydrateCache()
  cache.delete(key)
  cache.set(key, value)
  persistCache()
}

/** Clears in-memory and sessionStorage translation caches. Intended for unit tests. */
export function resetTranslateCacheForTests(): void {
  cache.clear()
  cacheHydrated = false
  const storage = getSessionStorage()
  try {
    storage?.removeItem(TRANSLATE_SESSION_KEY)
  } catch {
    // Ignore storage removal errors.
  }
}

interface LineChunk {
  start: number
  end: number
  lines: string[]
  passage: string
  oversized: boolean
}

function partitionLines(source: string[]): LineChunk[] {
  const lineBytes = source.map(bytes)
  const lineChars = source.map(chars)
  const chunks: LineChunk[] = []
  for (let start = 0; start < source.length;) {
    let end = start + 1
    let chunkBytes = lineBytes[start]!
    let chunkChars = lineChars[start]!
    while (end < source.length) {
      const nextBytes = chunkBytes + 1 + lineBytes[end]!
      const nextChars = chunkChars + 1 + lineChars[end]!
      if (nextBytes > MAX_BYTES || nextChars > MAX_CHARS) break
      chunkBytes = nextBytes
      chunkChars = nextChars
      end += 1
    }
    const lines = source.slice(start, end)
    chunks.push({
      start,
      end,
      lines,
      passage: lines.join('\n'),
      oversized: chunkBytes > MAX_BYTES || chunkChars > MAX_CHARS,
    })
    start = end
  }
  return chunks
}

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  signal: AbortSignal | undefined,
  worker: (item: T, index: number, signal: AbortSignal) => Promise<R>,
): Promise<R[]> {
  signal?.throwIfAborted()
  if (!items.length) return []

  const controller = new AbortController()
  const results = new Array<R>(items.length)
  let nextIndex = 0
  let remaining = items.length
  let settled = false
  let onAbort: (() => void) | undefined

  try {
    return await new Promise<R[]>((resolve, reject) => {
      const fail = (err: unknown) => {
        if (settled) return
        settled = true
        if (!controller.signal.aborted) controller.abort(err)
        reject(err)
      }

      onAbort = () => {
        if (!controller.signal.aborted) controller.abort(signal?.reason)
        fail(controller.signal.reason)
      }
      signal?.addEventListener('abort', onAbort, { once: true })
      if (signal?.aborted) {
        onAbort()
        return
      }

      const runWorker = async () => {
        while (!settled && !controller.signal.aborted) {
          const index = nextIndex++
          if (index >= items.length) return
          try {
            const value = await worker(items[index]!, index, controller.signal)
            if (settled) return
            if (controller.signal.aborted) {
              fail(controller.signal.reason)
              return
            }
            results[index] = value
            remaining -= 1
            if (remaining === 0) {
              settled = true
              resolve(results)
            }
          } catch (err) {
            fail(err)
            return
          }
        }
      }

      const workerCount = Math.min(limit, items.length)
      for (let i = 0; i < workerCount; i += 1) {
        void runWorker()
      }
    })
  } finally {
    if (onAbort) signal?.removeEventListener('abort', onAbort)
  }
}

async function translateChunks(text: string, to: string, signal?: AbortSignal, concurrency = MAX_CONCURRENCY): Promise<Passage> {
  const pieces = chunk(text, MAX_BYTES, MAX_CHARS)
  const out = await mapWithConcurrency(pieces, concurrency, signal, async (piece, _index, chunkSignal) => {
    chunkSignal.throwIfAborted()
    return hasEnoughJapanese(piece) ? (await viaDeepL(piece, to, chunkSignal)).text : piece
  })
  return { text: out.join(text.includes('\n') ? '\n' : ' ') }
}

async function pairedDeepL(text: string, to: string, signal?: AbortSignal): Promise<Passage> {
  const chunks = partitionLines(text.split('\n'))
  const results = await mapWithConcurrency(chunks, MAX_CONCURRENCY, signal, async (item, _index, chunkSignal) => {
    chunkSignal.throwIfAborted()
    // An oversized source line still owns one row, even when it needs several requests.
    if (item.oversized) return translateChunks(item.passage, to, chunkSignal, 1)
    if (!hasEnoughJapanese(item.passage)) {
      return { text: item.passage, groups: item.lines.map((line, i) => ({ start: i, end: i, text: line })) }
    }
    return viaDeepL(item.passage, to, chunkSignal, true)
  })
  const groups: TranslationGroup[] = []
  const output: string[] = []
  for (let i = 0; i < chunks.length; i += 1) {
    const item = chunks[i]!
    const result = results[i]!
    output.push(result.text)
    const matched = result.groups ?? alignTranslation(item.lines, result.text).groups
    groups.push(...matched.map((group) => ({
      ...group, start: group.start + item.start, end: group.end + item.start,
    })))
  }
  return { text: output.join('\n'), groups }
}

async function passageTranslation(text: string, to: string, signal?: AbortSignal, paired = false): Promise<Translated> {
  signal?.throwIfAborted()
  const key = `${paired ? 'lines' : 'text'}\n${to}\n${text}`
  const cached = readCachedTranslation(key)
  if (cached) return cached
  const passage = paired ? await pairedDeepL(text, to, signal) : await translateChunks(text, to, signal)
  const result: Translated = { ...passage, provider: 'DeepL' }
  signal?.throwIfAborted()
  writeCachedTranslation(key, result)
  return result
}

export async function translate(text: string, to = ENGLISH, signal?: AbortSignal): Promise<Translated> {
  return passageTranslation(text, to, signal)
}

/** Align the completed passage without changing translation context or copied text. */
export async function translateLines(
  lines: string[],
  to: string,
  signal?: AbortSignal,
): Promise<Translated> {
  const result = await passageTranslation(lines.join('\n'), to, signal, true)
  const groups = result.groups ?? alignTranslation(lines, result.text).groups
  const aligned = groups.length === lines.length && groups.every((group, i) => group.start === i && group.end === i)
  return { ...result, groups, ...(aligned ? { lines: groups.map((group) => group.text) } : {}) }
}
