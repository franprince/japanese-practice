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

type GlobalScheduling = typeof globalThis & {
  scheduler?: { yield?: () => Promise<void> }
}

const loadFreshDictionary = (tag: string): Promise<typeof import('../lib/dictionary')> =>
  import(`../lib/dictionary.ts?${tag}`)

describe('wordsWithKanjiAsync and time-sliced kanji indexing', () => {
  const commonRaw = JSON.parse(readFileSync('public/reader/data/words-common.json', 'utf8')) as RawWord[]
  const commonWords = toWords(commonRaw)

  it('matches wordsWithKanji and referenceWordsWithKanji identically across words-common.json and edge cases', async () => {
    const fresh = await loadFreshDictionary('kanji-async-parity')
    fresh.addWords(commonRaw)

    expect(fresh.wordsWithKanjiIfReady('日')).toBeUndefined()

    const testChars = [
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
      '々',
      '時',
      '鬱',
      '曖',
      '麓',
      '稀',
      '𠀋',
    ]

    for (const ch of testChars) {
      for (const limit of [1, 5, 12, 50]) {
        const actual = await fresh.wordsWithKanjiAsync(ch, limit)
        const expected = referenceWordsWithKanji(commonWords, ch, limit)
        expect(actual.map((w) => w.id)).toEqual(expected.map((w) => w.id))
        expect(actual.map((w) => w.id)).toEqual(fresh.wordsWithKanji(ch, limit).map((w) => w.id))
        expect(new Set(actual.map((w) => w.id)).size).toBe(actual.length)
      }
    }

    // Once warm, wordsWithKanjiIfReady returns the exact same ranked words synchronously.
    expect(fresh.wordsWithKanjiIfReady('日', 20)?.map((w) => w.id)).toEqual(
      referenceWordsWithKanji(commonWords, '日', 20).map((w) => w.id),
    )

    // Surrogate pairs, duplicate characters, limit <= 0, empty, lone surrogate, and multi-character queries.
    fresh.resetDictionary()
    const fixture: RawWord[] = [
      makeWord(['日々', '日日'], 'ひび', 'every day', { common: true, jlpt: 'N3' }),
      makeWord(['日曜日'], 'にちようび', 'Sunday', { common: true, jlpt: 'N5' }),
      makeWord(['日本'], 'にほん', 'Japan', { common: true, jlpt: 'N5' }),
      makeWord(['日本語'], 'にほんご', 'Japanese language', { common: true, jlpt: 'N5' }),
      makeWord(['𠮷野家'], 'よしのや', 'Yoshinoya', { common: false, jlpt: '' }),
      makeWord(['𠮷𠮷'], 'よしよし', 'repeated astral kanji', { common: true, jlpt: 'N2' }),
      makeWord(['𠮟る'], 'しかる', 'to scold', { common: true, jlpt: 'N3' }),
      makeWord([], 'かなだけ', 'kana only', { common: true, jlpt: 'N5' }),
    ]
    const expectedFixture = toWords(fixture)
    fresh.addWords(fixture)

    expect(await fresh.wordsWithKanjiAsync('日', 0)).toEqual([])
    expect(await fresh.wordsWithKanjiAsync('日', -3)).toEqual([])
    expect(await fresh.wordsWithKanjiAsync('日本', 0)).toEqual([])

    for (const ch of ['日', '々', '𠮷', '𠮟', '野', '日本', '', '𠮷'[0]!]) {
      const actual = await fresh.wordsWithKanjiAsync(ch, 12)
      const expected = referenceWordsWithKanji(expectedFixture, ch, 12)
      expect(actual.map((w) => w.id)).toEqual(expected.map((w) => w.id))
      expect(actual.map((w) => w.id)).toEqual(fresh.wordsWithKanji(ch, 12).map((w) => w.id))
      expect(new Set(actual.map((w) => w.id)).size).toBe(actual.length)
    }
  })

  it('shares one in-flight pass across concurrent callers and covers mid-pass addWords and interleaved sync calls', async () => {
    const fresh = await loadFreshDictionary('kanji-async-concurrency')
    // Use 4x commonRaw so indexing reliably yields at least twice.
    for (let i = 0; i < 4; i++) fresh.addWords(commonRaw)
    fresh.addWords([makeWord(['𠀋先'], 'せんこう', 'initial astral word', { common: false, jlpt: '' })])

    const g = globalThis as GlobalScheduling
    const prevScheduler = g.scheduler
    let yieldCalls = 0
    let appendedMidPass = false
    let syncInterleaved = false

    g.scheduler = {
      yield: async () => {
        yieldCalls++
        if (!appendedMidPass) {
          appendedMidPass = true
          // Simulate loadRest appending a higher-ranked word while the async pass is yielded.
          fresh.addWords([makeWord(['𠀋'], 'こうぞく', 'appended astral word', { common: true, jlpt: 'N5' })])
        } else if (!syncInterleaved) {
          syncInterleaved = true
          // Interleave a synchronous lookup mid-pass.
          fresh.wordsWithKanji('𠀋')
        }
        await new Promise<void>((resolve) => setTimeout(resolve, 0))
      },
    }

    try {
      const [first, second, third] = await Promise.all([
        fresh.wordsWithKanjiAsync('𠀋'),
        fresh.wordsWithKanjiAsync('日'),
        fresh.wordsWithKanjiAsync('𠀋'),
      ])

      expect(yieldCalls).toBeGreaterThan(0)
      expect(appendedMidPass).toBe(true)
      expect(first.map((w) => w.kanji[0])).toEqual(['𠀋', '𠀋先'])
      expect(third.map((w) => w.kanji[0])).toEqual(['𠀋', '𠀋先'])
      expect(new Set(first.map((w) => w.id)).size).toBe(first.length)
      expect(second.length).toBe(12)
      expect(new Set(second.map((w) => w.id)).size).toBe(second.length)
    } finally {
      g.scheduler = prevScheduler
    }
  })

  it('starts a fresh pass for words appended after a single-slice pass completes', async () => {
    const fresh = await loadFreshDictionary('kanji-async-single-slice')
    fresh.addWords([makeWord(['木曜日'], 'もくようび', 'Thursday', { common: true, jlpt: 'N5' })])
    expect((await fresh.wordsWithKanjiAsync('木')).map((w) => w.kanji[0])).toEqual(['木曜日'])

    fresh.addWords([makeWord(['木'], 'き', 'tree', { common: true, jlpt: 'N5' })])
    expect(fresh.wordsWithKanjiIfReady('木')).toBeUndefined()
    expect((await fresh.wordsWithKanjiAsync('木')).map((w) => w.kanji[0])).toEqual(['木', '木曜日'])
  })

  it('aborts stale in-flight passes cleanly when resetDictionary() is called mid-pass', async () => {
    const fresh = await loadFreshDictionary('kanji-async-reset')
    for (let i = 0; i < 4; i++) fresh.addWords(commonRaw)

    const g = globalThis as GlobalScheduling
    const prevScheduler = g.scheduler
    let resetTriggered = false

    g.scheduler = {
      yield: async () => {
        if (!resetTriggered) {
          resetTriggered = true
          fresh.resetDictionary()
          fresh.addWords([makeWord(['本'], 'ほん', 'book after reset', { common: true, jlpt: 'N5' })])
        }
        await new Promise<void>((resolve) => setTimeout(resolve, 0))
      },
    }

    try {
      const staleResult = await fresh.wordsWithKanjiAsync('日')
      expect(resetTriggered).toBe(true)
      expect(staleResult).toEqual([])

      const freshResult = await fresh.wordsWithKanjiAsync('本')
      expect(freshResult.map((w) => w.kanji[0])).toEqual(['本'])
      expect(freshResult.map((w) => w.id)).toEqual([0])
    } finally {
      g.scheduler = prevScheduler
    }
  })

  it('falls back to setTimeout yielding when scheduler.yield is unavailable', async () => {
    const fresh = await loadFreshDictionary('kanji-async-timeout-fallback')
    for (let i = 0; i < 4; i++) fresh.addWords(commonRaw)

    const g = globalThis as GlobalScheduling
    const prevScheduler = g.scheduler
    g.scheduler = undefined

    let macrotaskTicks = 0
    let done = false
    const pump = () => {
      if (done) return
      macrotaskTicks++
      setTimeout(pump, 0)
    }
    setTimeout(pump, 0)

    try {
      const results = await fresh.wordsWithKanjiAsync('日')
      done = true
      expect(macrotaskTicks).toBeGreaterThan(0)
      expect(results.length).toBe(12)
      expect(new Set(results.map((w) => w.id)).size).toBe(results.length)
    } finally {
      done = true
      g.scheduler = prevScheduler
    }
  })

  it('keeps single-slice blocking duration under 16 ms p50 on words-common.json and simulated 207,999-word JMdict scale', async () => {
    const fresh = await loadFreshDictionary('kanji-async-slice-budget')
    const g = globalThis as GlobalScheduling
    const prevScheduler = g.scheduler

    const measureAsyncIndexing = async (char: string) => {
      const slices: number[] = []
      let sliceStart = performance.now()

      g.scheduler = {
        yield: async () => {
          slices.push(performance.now() - sliceStart)
          await new Promise<void>((resolve) => setTimeout(resolve, 0))
          sliceStart = performance.now()
        },
      }

      const results = await fresh.wordsWithKanjiAsync(char)
      slices.push(performance.now() - sliceStart)
      const p50SliceMs = percentile(slices, 0.5)
      return { results, yieldCount: slices.length - 1, p50SliceMs }
    }

    try {
      // Common scale: 23,111 words
      fresh.addWords(commonRaw)
      const commonRun = await measureAsyncIndexing('日')
      expect(commonRun.p50SliceMs).toBeLessThan(16)
      expect(commonRun.results.map((w) => w.id)).toEqual(
        referenceWordsWithKanji(commonWords, '日').map((w) => w.id),
      )

      // Post-build lookups remain sub-millisecond p50.
      const sampleKanji = ['日', '人', '本', '学', '生', '見', '行', '大', '中', '出', '時', '年']
      for (const ch of sampleKanji) await fresh.wordsWithKanjiAsync(ch)
      const warmTimes: number[] = []
      for (let i = 0; i < 60; i++) {
        const ch = sampleKanji[i % sampleKanji.length]!
        const start = performance.now()
        const res = await fresh.wordsWithKanjiAsync(ch)
        warmTimes.push(performance.now() - start)
        expect(res.length).toBeGreaterThan(0)
      }
      expect(percentile(warmTimes, 0.5)).toBeLessThan(1.0)

      // Simulated full JMdict scale: 207,999 words (9x commonRaw)
      const simulatedRest: RawWord[] = []
      for (let i = 0; i < 8; i++) simulatedRest.push(...commonRaw)
      fresh.addWords(simulatedRest)
      expect(fresh.wordCount()).toBe(commonRaw.length * 9)

      const fullRun = await measureAsyncIndexing('日')
      expect(fullRun.yieldCount).toBeGreaterThan(0)
      expect(fullRun.p50SliceMs).toBeLessThan(16)
      expect(fullRun.results.length).toBe(12)
    } finally {
      g.scheduler = prevScheduler
    }
  }, 15_000)
})
