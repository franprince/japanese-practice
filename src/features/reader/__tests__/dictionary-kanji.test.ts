import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'bun:test'
import type { RawWord, Word } from '../lib/dictionary'

// Isolate this suite from other reader tests while reusing one module instance.
const modulePath = '../lib/dictionary.ts?kanji-index'
const dict: typeof import('../lib/dictionary') = await import(modulePath)

/** Reference full-scan implementation matching the original wordsWithKanji behavior. */
function referenceWordsWithKanji(allWords: Word[], char: string, limit = 12): Word[] {
  if (limit <= 0) return []
  const found: Word[] = []
  for (const w of allWords) if (w.kanji.some((k) => k.includes(char))) found.push(w)
  const rank = (w: Word) => (w.common ? 0 : 2) + (w.jlpt ? 0 : 1) + (w.kanji[0]?.length ?? 0) / 10
  return found.sort((a, b) => rank(a) - rank(b) || a.id - b.id).slice(0, limit)
}

function toWords(raw: RawWord[], startId = 0): Word[] {
  return raw.map(([kanji, kana, senses, flags, jlpt], idx) => ({
    id: startId + idx,
    kanji,
    kana,
    senses: senses.map(([pos, glosses, notes]) => ({ pos, glosses, notes })),
    common: (flags & 1) === 1,
    jlpt,
  }))
}

const makeWord = (
  kanji: string[],
  kana: string,
  gloss: string,
  { common = false, jlpt = '' } = {},
): RawWord => [kanji, [kana], [[['noun'], [gloss], []]], common ? 1 : 0, jlpt]

function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length * p)]!
}

describe('wordsWithKanji lazy inverted index', () => {
  const commonRaw = JSON.parse(readFileSync('public/reader/data/words-common.json', 'utf8')) as RawWord[]
  const commonWords = toWords(commonRaw)

  afterEach(() => {
    dict.resetDictionary()
  })

  it('matches reference full-scan ordering identically across words-common.json', () => {
    dict.addWords(commonRaw)

    const testChars = [
      // High-frequency kanji
      '日',
      '人',
      '本',
      '学',
      '生',
      '見',
      '行',
      '大',
      '中',
      '出',
      // Kanji appearing in duplicate-character words (日々, 人々, 時々)
      '々',
      '時',
      // Rare / low-frequency kanji
      '鬱',
      '曖',
      '麓',
      '稀',
      // Unmatched character
      '𠀋',
    ]

    for (const ch of testChars) {
      for (const limit of [1, 5, 12, 50]) {
        const actual = dict.wordsWithKanji(ch, limit)
        const expected = referenceWordsWithKanji(commonWords, ch, limit)
        expect(actual.map((w) => w.id)).toEqual(expected.map((w) => w.id))
        expect(new Set(actual.map((w) => w.id)).size).toBe(actual.length)
      }
    }

    // Repeated call on already-sorted bucket returns identical results.
    expect(dict.wordsWithKanji('日', 20).map((w) => w.id)).toEqual(
      referenceWordsWithKanji(commonWords, '日', 20).map((w) => w.id),
    )
  })

  it('deduplicates repeated characters within a word and handles surrogate pairs cleanly', () => {
    const fixture: RawWord[] = [
      makeWord(['日々', '日日'], 'ひび', 'every day', { common: true, jlpt: 'N3' }),
      makeWord(['日曜日'], 'にちようび', 'Sunday', { common: true, jlpt: 'N5' }),
      makeWord(['𠮷野家'], 'よしのや', 'Yoshinoya', { common: false, jlpt: '' }),
      makeWord(['𠮷𠮷'], 'よしよし', 'repeated astral kanji', { common: true, jlpt: 'N2' }),
      makeWord(['𠮟る'], 'しかる', 'to scold', { common: true, jlpt: 'N3' }),
      makeWord([], 'かなだけ', 'kana only', { common: true, jlpt: 'N5' }),
    ]
    const expectedWords = toWords(fixture)
    dict.addWords(fixture)

    for (const ch of ['日', '々', '𠮷', '𠮟', '野']) {
      const actual = dict.wordsWithKanji(ch, 12)
      const expected = referenceWordsWithKanji(expectedWords, ch, 12)
      expect(actual.map((w) => w.id)).toEqual(expected.map((w) => w.id))
      expect(new Set(actual.map((w) => w.id)).size).toBe(actual.length)
    }

    // Non-BMP surrogate pair matches only the exact astral character, not a BMP prefix.
    expect(dict.wordsWithKanji('𠮷').map((w) => w.kanji[0])).toEqual(['𠮷𠮷', '𠮷野家'])
    expect(dict.wordsWithKanji('𠮟').map((w) => w.kanji[0])).toEqual(['𠮟る'])
  })

  it('handles limit <= 0 and falls back for empty, multi-character, and lone-surrogate inputs', () => {
    const fixture: RawWord[] = [
      makeWord(['日本'], 'にほん', 'Japan', { common: true, jlpt: 'N5' }),
      makeWord(['日本語'], 'にほんご', 'Japanese language', { common: true, jlpt: 'N5' }),
      makeWord(['本日'], 'ほんじつ', 'today', { common: true, jlpt: 'N3' }),
      makeWord(['𠮷野'], 'よしの', 'Yoshino', { common: false, jlpt: '' }),
      makeWord([], 'ひらがな', 'kana only', { common: true, jlpt: 'N5' }),
    ]
    const expectedWords = toWords(fixture)
    dict.addWords(fixture)

    expect(dict.wordsWithKanji('日', 0)).toEqual([])
    expect(dict.wordsWithKanji('日', -5)).toEqual([])
    expect(dict.wordsWithKanji('日本', 0)).toEqual([])

    // Multi-character fallback matches substring via k.includes(char)
    expect(dict.wordsWithKanji('日本', 10).map((w) => w.id)).toEqual(
      referenceWordsWithKanji(expectedWords, '日本', 10).map((w) => w.id),
    )

    // Empty string fallback matches all words with at least one kanji spelling
    expect(dict.wordsWithKanji('', 10).map((w) => w.id)).toEqual(
      referenceWordsWithKanji(expectedWords, '', 10).map((w) => w.id),
    )

    // Lone high surrogate falls back to String.prototype.includes equivalence
    const highSurrogate = '𠮷'[0]!
    expect(dict.wordsWithKanji(highSurrogate, 10).map((w) => w.id)).toEqual(
      referenceWordsWithKanji(expectedWords, highSurrogate, 10).map((w) => w.id),
    )
  })

  it('incrementally indexes words appended by a second addWords call (loadRest)', () => {
    const initialBatch: RawWord[] = [
      makeWord(['木曜日'], 'もくようび', 'Thursday', { common: true, jlpt: 'N5' }),
      makeWord(['材木'], 'ざいもく', 'lumber', { common: false, jlpt: '' }),
      makeWord(['山道'], 'やまみち', 'mountain path', { common: true, jlpt: 'N3' }),
    ]
    dict.addWords(initialBatch)

    // Trigger initial indexing and sorting for both '木' and '山'.
    expect(dict.wordsWithKanji('木').map((w) => w.kanji[0])).toEqual(['木曜日', '材木'])
    expect(dict.wordsWithKanji('山').map((w) => w.kanji[0])).toEqual(['山道'])

    // Simulate loadRest appending a higher-ranked '木' word, a lower-ranked '木' word, and a new '川' word.
    const restBatch: RawWord[] = [
      makeWord(['木'], 'き', 'tree', { common: true, jlpt: 'N5' }),
      makeWord(['大木'], 'たいぼく', 'large tree', { common: true, jlpt: '' }),
      makeWord(['川'], 'かわ', 'river', { common: true, jlpt: 'N5' }),
    ]
    dict.addWords(restBatch)

    const allWords = toWords([...initialBatch, ...restBatch])
    expect(dict.wordsWithKanji('木').map((w) => w.id)).toEqual(
      referenceWordsWithKanji(allWords, '木').map((w) => w.id),
    )
    expect(dict.wordsWithKanji('木').map((w) => w.kanji[0])).toEqual(['木', '木曜日', '大木', '材木'])
    expect(dict.wordsWithKanji('山').map((w) => w.kanji[0])).toEqual(['山道'])
    expect(dict.wordsWithKanji('川').map((w) => w.kanji[0])).toEqual(['川'])
  })

  it('clears kanji index state on resetDictionary()', () => {
    dict.addWords([
      makeWord(['本'], 'ほん', 'book', { common: true, jlpt: 'N5' }),
      makeWord(['日本'], 'にほん', 'Japan', { common: true, jlpt: 'N5' }),
    ])
    expect(dict.wordsWithKanji('本').map((w) => w.kanji[0])).toEqual(['本', '日本'])

    dict.resetDictionary()
    expect(dict.wordsWithKanji('本')).toEqual([])

    dict.addWords([
      makeWord(['本当'], 'ほんとう', 'truth', { common: true, jlpt: 'N5' }),
    ])
    const results = dict.wordsWithKanji('本')
    expect(results.map((w) => w.kanji[0])).toEqual(['本当'])
    expect(results.map((w) => w.id)).toEqual([0])
  })

  it('delivers sub-millisecond p50 lookups at common (23,111) and full JMdict (207,999) scale', () => {
    const sampleKanji = ['日', '人', '本', '学', '生', '見', '行', '大', '中', '出', '時', '年']

    // Common scale: 23,111 words (baseline: 2.48 ms p50)
    dict.addWords(commonRaw)
    // Warm up initial lazy index and bucket sorts
    for (const ch of sampleKanji) dict.wordsWithKanji(ch)

    const commonTimes: number[] = []
    for (let i = 0; i < 60; i++) {
      const ch = sampleKanji[i % sampleKanji.length]!
      const start = performance.now()
      const res = dict.wordsWithKanji(ch)
      commonTimes.push(performance.now() - start)
      expect(res.length).toBeGreaterThan(0)
    }
    const commonP50 = percentile(commonTimes, 0.5)
    expect(commonP50).toBeLessThan(1.0)

    // Full JMdict scale: 207,999 words (9x commonRaw; baseline: 22.40 ms p50)
    const simulatedRest: RawWord[] = []
    for (let i = 0; i < 8; i++) simulatedRest.push(...commonRaw)
    dict.addWords(simulatedRest)
    expect(dict.wordCount()).toBe(commonRaw.length * 9)

    // Warm up incremental tail index and touched bucket sorts
    for (const ch of sampleKanji) dict.wordsWithKanji(ch)

    const fullTimes: number[] = []
    for (let i = 0; i < 60; i++) {
      const ch = sampleKanji[i % sampleKanji.length]!
      const start = performance.now()
      const res = dict.wordsWithKanji(ch)
      fullTimes.push(performance.now() - start)
      expect(res.length).toBeGreaterThan(0)
    }
    const fullP50 = percentile(fullTimes, 0.5)
    expect(fullP50).toBeLessThan(1.0)
  }, 15_000)
})
