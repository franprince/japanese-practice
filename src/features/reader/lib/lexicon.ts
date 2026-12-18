// Builds the conversion lexicon from data the reader already loads: kuromoji's IPADIC dictionary
// (every word with its reading and costs) and JMdict's common words (to favour learner vocabulary).
import type { IpadicFeatures, Tokenizer } from 'kuromoji'
import type { Entry, Lexicon } from './convert'
import type { RawWord, Word } from './dictionary'
import { baseReading, kataToHira } from './japanese'

// kuromoji's dictionary internals, which its types do not describe.
type Buffer = { buffer: Uint8Array; getShort(i: number): number; getInt(i: number): number }
type Internals = {
  token_info_dictionary: { dictionary: Buffer; pos_buffer: Buffer }
  viterbi_searcher: { connection_costs: { get(right: number, left: number): number } }
}

// Each token info record is left id, right id and cost (2 bytes each), then its feature offset (4).
const RECORD = 10
// IPADIC features after the surface: pos, 3 subclasses, conjugation type and form, base, reading.
const POS = 1, SUB = 2, BASE = 7, READING = 8

/** Bonus for JMdict's common words; JLPT words get more, the easiest levels most. */
const JLPT_BONUS: Record<string, number> = { N5: 4000, N4: 3300, N3: 2600, N2: 1900, N1: 1200 }
const COMMON_BONUS = 800

/** JMdict's common words: the bonus for each spelling and reading, and whether it is a noun. */
export type CommonWords = Map<string, { bonus: number; noun: boolean }>

/** Compact main-thread → worker tuple for IME conversion: [surface, readingHira, bonus, noun]. */
export type CommonWordTuple = [surface: string, reading: string, bonus: number, noun: boolean]

const key = (surface: string, reading: string) => `${surface}\t${reading}`

// JMdict has no potential verbs (弾ける, can play), which IPADIC lists as words of their own; they
// take the bonus of the verb they are made from, found by turning the e-row ending back: ける → く.
const POTENTIAL: Record<string, string> = { え: 'う', け: 'く', げ: 'ぐ', せ: 'す', て: 'つ', ね: 'ぬ', べ: 'ぶ', め: 'む', れ: 'る' }

function addCommonWordTuples(
  deduped: Map<string, CommonWordTuple>,
  kanji: string[],
  kana: string[],
  bonus: number,
  noun: boolean,
) {
  for (const reading of kana) {
    const hira = kataToHira(reading)
    for (const surface of kanji) {
      const k = key(surface, hira)
      const current = deduped.get(k)
      if (current) {
        if (bonus > current[2]) current[2] = bonus
        if (noun) current[3] = true
      } else {
        deduped.set(k, [surface, hira, bonus, noun])
      }
    }
  }
}

export function commonWordTuples(raw: RawWord[]): CommonWordTuple[] {
  const deduped = new Map<string, CommonWordTuple>()
  for (const [kanji, kana, senses, flags, jlpt] of raw) {
    const bonus = JLPT_BONUS[jlpt] ?? ((flags & 1) === 1 ? COMMON_BONUS : 0)
    if (!bonus || !kanji.length) continue
    const noun = senses.some(([pos]) => pos.includes('noun'))
    addCommonWordTuples(deduped, kanji, kana, bonus, noun)
  }
  return [...deduped.values()]
}

export function commonWordTuplesFromWords(words: readonly Word[]): CommonWordTuple[] {
  const deduped = new Map<string, CommonWordTuple>()
  for (const { kanji, kana, senses, common, jlpt } of words) {
    const bonus = JLPT_BONUS[jlpt] ?? (common ? COMMON_BONUS : 0)
    if (!bonus || !kanji.length) continue
    const noun = senses.some((s) => s.pos.includes('noun'))
    addCommonWordTuples(deduped, kanji, kana, bonus, noun)
  }
  return [...deduped.values()]
}

export function commonWordsFromTuples(tuples: CommonWordTuple[]): CommonWords {
  const words: CommonWords = new Map()
  for (const [surface, reading, bonus, noun] of tuples) {
    const k = key(surface, reading)
    const current = words.get(k)
    if (current) {
      words.set(k, { bonus: Math.max(current.bonus, bonus), noun: noun || current.noun })
    } else {
      words.set(k, { bonus, noun })
    }
  }
  return words
}

export function commonWords(raw: RawWord[]): CommonWords {
  return commonWordsFromTuples(commonWordTuples(raw))
}

// JMdict nouns IPADIC lacks for a reading, or has only as a proper noun (日本 read にほん), join as
// plain nouns at this cost.
const ADDED_NOUN_COST = 6000

const COMMA = 0x2c
const ASTERISK = 0x2a
const DEFAULT_CHUNK_SIZE = 16_384

const utf8Encoder = new TextEncoder()
const NOUN_POS_BYTES = utf8Encoder.encode('名詞')
const GENERAL_SUB_BYTES = utf8Encoder.encode('一般')
const PROPER_NOUN_BYTES = utf8Encoder.encode('固有名詞')

function bytesEqual(bytes: Uint8Array, start: number, end: number, target: Uint8Array): boolean {
  const len = target.length
  if (end - start !== len) return false
  for (let i = 0; i < len; i++) {
    if (bytes[start + i] !== target[i]) return false
  }
  return true
}

const MAX_DIRECT_CODE_UNITS = 64

/** Decodes a UTF-8 reading slice directly into hiragana, falling back to TextDecoder for 4-byte, long, or invalid UTF-8. */
function decodeReadingAsHira(bytes: Uint8Array, start: number, end: number, utf8: TextDecoder, codes: number[]): string {
  let n = 0
  let i = start
  while (i < end) {
    if (n >= MAX_DIRECT_CODE_UNITS) return kataToHira(utf8.decode(bytes.subarray(start, end)))
    const b1 = bytes[i]!
    if (b1 < 0x80) {
      codes[n++] = b1
      i++
    } else if (b1 >= 0xc2 && b1 <= 0xdf && i + 1 < end) {
      const b2 = bytes[i + 1]!
      if ((b2 & 0xc0) !== 0x80) return kataToHira(utf8.decode(bytes.subarray(start, end)))
      codes[n++] = ((b1 & 0x1f) << 6) | (b2 & 0x3f)
      i += 2
    } else if (b1 >= 0xe0 && b1 <= 0xef && i + 2 < end) {
      const b2 = bytes[i + 1]!
      const b3 = bytes[i + 2]!
      if ((b2 & 0xc0) !== 0x80 || (b3 & 0xc0) !== 0x80) {
        return kataToHira(utf8.decode(bytes.subarray(start, end)))
      }
      let cp = ((b1 & 0x0f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f)
      if (cp < 0x800 || (cp >= 0xd800 && cp <= 0xdfff)) {
        return kataToHira(utf8.decode(bytes.subarray(start, end)))
      }
      if (cp >= 0x30a1 && cp <= 0x30f6) cp -= 0x60
      codes[n++] = cp
      i += 3
    } else {
      return kataToHira(utf8.decode(bytes.subarray(start, end)))
    }
  }
  switch (n) {
    case 0:
      return ''
    case 1:
      return String.fromCharCode(codes[0]!)
    case 2:
      return String.fromCharCode(codes[0]!, codes[1]!)
    case 3:
      return String.fromCharCode(codes[0]!, codes[1]!, codes[2]!)
    case 4:
      return String.fromCharCode(codes[0]!, codes[1]!, codes[2]!, codes[3]!)
    case 5:
      return String.fromCharCode(codes[0]!, codes[1]!, codes[2]!, codes[3]!, codes[4]!)
    case 6:
      return String.fromCharCode(codes[0]!, codes[1]!, codes[2]!, codes[3]!, codes[4]!, codes[5]!)
    case 7:
      return String.fromCharCode(codes[0]!, codes[1]!, codes[2]!, codes[3]!, codes[4]!, codes[5]!, codes[6]!)
    case 8:
      return String.fromCharCode(codes[0]!, codes[1]!, codes[2]!, codes[3]!, codes[4]!, codes[5]!, codes[6]!, codes[7]!)
    default:
      codes.length = n
      return String.fromCharCode(...codes)
  }
}

export type AsyncLexiconOptions = {
  /** Number of dictionary records to index per event-loop turn. */
  chunkSize?: number
  /** Custom yield function between chunks (defaults to a macrotask turn). */
  yieldToEventLoop?: () => Promise<void>
}

function createYielder(): { yieldTurn: () => Promise<void>; close: () => void } {
  if (typeof MessageChannel !== 'undefined') {
    const channel = new MessageChannel()
    return {
      yieldTurn: () =>
        new Promise<void>((resolve) => {
          channel.port1.onmessage = () => resolve()
          channel.port2.postMessage(undefined)
        }),
      close: () => {
        channel.port1.onmessage = null
        channel.port1.close()
        channel.port2.close()
      },
    }
  }
  return {
    yieldTurn: () => new Promise<void>((resolve) => setTimeout(resolve, 0)),
    close: () => undefined,
  }
}

function createLexiconBuilder(tokenizer: Tokenizer<IpadicFeatures>, common: CommonWords) {
  const { token_info_dictionary: info, viterbi_searcher: searcher } = tokenizer as unknown as Internals
  const { dictionary, pos_buffer: features } = info
  // Feature strings are UTF-8 ending in a 0 byte; scanning bytes directly avoids decoding the
  // entire 40 MB buffer or allocating per-record field arrays during indexing.
  const bytes = features.buffer
  const bytesLen = bytes.length
  const utf8 = new TextDecoder()
  const featuresAt = (id: number) => {
    const start = dictionary.getInt(id + 6)
    const end = bytes.indexOf(0, start)
    return utf8.decode(bytes.subarray(start, end === -1 ? bytesLen : end))
  }

  const totalLimit = Math.floor(dictionary.buffer.length / RECORD) * RECORD
  // Precompute readings of common nouns so surface/SUB extraction only runs for matching records.
  const commonNounReadings = new Set<string>()
  for (const [k, word] of common) {
    if (!word.noun) continue
    const tab = k.indexOf('\t')
    if (tab !== -1) commonNounReadings.add(k.slice(tab + 1))
  }
  const hasCommonNouns = commonNounReadings.size > 0

  // Reading → single record offset or array of offsets. Records are decoded once they are looked up.
  const byReading = new Map<string, number | number[]>()
  const known = new Set<string>()
  const codes = new Array<number>(MAX_DIRECT_CODE_UNITS)
  let noun: number | undefined

  function indexRange(startId: number, endId: number): boolean {
    for (let id = startId; id < endId; id += RECORD) {
      const start = dictionary.getInt(id + 6)
      // kuromoji's dictionary buffer is zero-padded; only record 0 uses offset 0.
      if (id > 0 && start === 0) return false
      if (start < 0 || start >= bytesLen) continue

      let p = start
      let commas = 0
      let surfaceEnd = -1
      let posEnd = -1
      let subEnd = -1
      let readingStart = -1
      let readingEnd = -1

      while (p < bytesLen) {
        const b = bytes[p]!
        if (b === 0) break
        if (b === COMMA) {
          commas++
          if (commas === 1) surfaceEnd = p
          else if (commas === 2) posEnd = p
          else if (commas === 3) subEnd = p
          else if (commas === READING) readingStart = p + 1
          else if (commas === READING + 1) {
            readingEnd = p
            break
          }
        }
        p++
      }
      if (readingStart === -1) continue
      if (readingEnd === -1) readingEnd = p
      if (readingEnd <= readingStart) continue
      if (readingEnd - readingStart === 1 && bytes[readingStart] === ASTERISK) continue

      const hira = decodeReadingAsHira(bytes, readingStart, readingEnd, utf8, codes)
      const existing = byReading.get(hira)
      if (existing === undefined) {
        byReading.set(hira, id)
      } else if (typeof existing === 'number') {
        byReading.set(hira, [existing, id])
      } else {
        existing.push(id)
      }

      if (hasCommonNouns && commonNounReadings.has(hira)) {
        if (!bytesEqual(bytes, posEnd + 1, subEnd, PROPER_NOUN_BYTES)) {
          const surface = utf8.decode(bytes.subarray(start, surfaceEnd))
          const k = key(surface, hira)
          if (common.get(k)?.noun) known.add(k)
        }
      }

      if (
        noun === undefined &&
        bytesEqual(bytes, surfaceEnd + 1, posEnd, NOUN_POS_BYTES) &&
        bytesEqual(bytes, posEnd + 1, subEnd, GENERAL_SUB_BYTES)
      ) {
        noun = id
      }
    }
    return true
  }

  function finalize(): Lexicon {
    const added = new Map<string, Entry[]>()
    if (noun !== undefined) {
      const nounLeft = dictionary.getShort(noun)
      const nounRight = dictionary.getShort(noun + 2)
      for (const [k, word] of common) {
        if (!word.noun || known.has(k)) continue
        const [surface, reading] = k.split('\t') as [string, string]
        const entry = { surface, left: nounLeft, right: nounRight, cost: ADDED_NOUN_COST, pos: '名詞', sub: '一般', base: surface }
        const list = added.get(reading)
        if (list) list.push(entry)
        else added.set(reading, [entry])
      }
    }
    const decoded = new Map<string, Entry[]>()
    const costs = searcher.connection_costs
    const bonusOf = (surface: string, reading: string) => common.get(key(surface, reading))?.bonus ?? 0
    const decodeEntry = (id: number): Entry => {
      const f = featuresAt(id).split(',')
      return {
        surface: f[0]!,
        left: dictionary.getShort(id),
        right: dictionary.getShort(id + 2),
        cost: dictionary.getShort(id + 4),
        pos: f[POS]!,
        sub: f[SUB]!,
        base: f[BASE]!,
      }
    }
    return {
      lookup(reading) {
        let entries = decoded.get(reading)
        if (!entries) {
          const stored = byReading.get(reading)
          entries = []
          if (typeof stored === 'number') {
            entries.push(decodeEntry(stored))
          } else if (stored !== undefined) {
            for (let i = 0; i < stored.length; i++) entries.push(decodeEntry(stored[i]!))
          }
          const extra = added.get(reading)
          if (extra) entries.push(...extra)
          decoded.set(reading, entries)
        }
        return entries
      },
      connect: (right, left) => costs.get(right, left),
      bonus: (entry, reading) => bonusOf(entry.surface, reading),
      // JMdict lists dictionary forms, so a conjugated verb is looked up as one: 弾き/ひき as 弾く/ひく.
      verbBonus({ surface, base }, reading) {
        const read = baseReading(surface, base, reading)
        const bonus = bonusOf(base, read)
        const u = POTENTIAL[base.at(-2) ?? '']
        if (!u || !base.endsWith('る') || read.at(-2) !== base.at(-2)) return bonus
        return Math.max(bonus, bonusOf(base.slice(0, -2) + u, read.slice(0, -2) + u))
      },
    }
  }

  return { totalLimit, indexRange, finalize }
}

export function kuromojiLexicon(tokenizer: Tokenizer<IpadicFeatures>, common: CommonWords = new Map()): Lexicon {
  const builder = createLexiconBuilder(tokenizer, common)
  builder.indexRange(0, builder.totalLimit)
  return builder.finalize()
}

/** Builds the conversion lexicon in cooperative chunks so worker messages can interleave. */
export async function kuromojiLexiconAsync(
  tokenizer: Tokenizer<IpadicFeatures>,
  common: CommonWords = new Map(),
  options: AsyncLexiconOptions = {},
): Promise<Lexicon> {
  const builder = createLexiconBuilder(tokenizer, common)
  const chunkBytes = Math.max(1, Math.floor(options.chunkSize ?? DEFAULT_CHUNK_SIZE)) * RECORD
  const yielder = options.yieldToEventLoop ? undefined : createYielder()
  const yieldTurn = options.yieldToEventLoop ?? yielder!.yieldTurn
  try {
    for (let id = 0; id < builder.totalLimit; id += chunkBytes) {
      const more = builder.indexRange(id, Math.min(id + chunkBytes, builder.totalLimit))
      if (!more) break
      if (id + chunkBytes < builder.totalLimit) await yieldTurn()
    }
  } finally {
    yielder?.close()
  }
  return builder.finalize()
}
