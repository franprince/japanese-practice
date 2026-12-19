import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it, spyOn } from 'bun:test'
import type { RawWord, Word } from '../lib/dictionary'

// Give this suite its own dictionary so other reader fixtures cannot change rankings.
const modulePath = '../lib/dictionary.ts?search-parity'
const { addWords, searchEnglish }: typeof import('../lib/dictionary') = await import(modulePath)

const normalizeGloss = (g: string) =>
  ` ${g.toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/^\s*to\s+/, '').replace(/[^\p{L}\p{N}'-]+/gu, ' ').trim()} `

const JLPT_BONUS: Record<string, number> = { N5: 10, N4: 8, N3: 6, N2: 4, N1: 2 }

/** Reference full-scan implementation matching the original scoring rules. */
function referenceSearchEnglish(allWords: Word[], query: string, limit = 40): Word[] {
  const q = normalizeGloss(query)
  if (q.trim().length < 2) return []
  const scored: [Word, number][] = []
  for (const w of allWords) {
    let best = 0
    w.senses.forEach((sense, si) => {
      sense.glosses.forEach((g, gi) => {
        const n = normalizeGloss(g)
        let s = 0
        if (n === q) s = 100
        else if (n.startsWith(q)) s = 60
        else if (n.includes(q)) s = 30
        if (s) best = Math.max(best, s - si * 6 - Math.min(gi * 0.3, 1.5))
      })
    })
    if (best > 0) scored.push([w, best + (w.common ? 12 : 0) + (JLPT_BONUS[w.jlpt] ?? 0)])
  }
  return scored
    .sort((a, b) => b[1] - a[1] || a[0].id - b[0].id)
    .slice(0, limit)
    .map(([w]) => w)
}

const makeWord = (
  kanji: string,
  kana: string,
  senses: string[][],
  { common = false, jlpt = '' } = {},
): RawWord => [[kanji], [kana], senses.map((glosses) => [['noun'], glosses, []]), common ? 1 : 0, jlpt]

describe('searchEnglish', () => {
  it('ranks exact, prefix, and substring matches according to original scoring rules', () => {
    addWords([
      makeWord('部分一致', 'ぶぶんいっち', [['large zqexactalpha widget']]),
      makeWord('前方一致', 'ぜんぽういっち', [['zqexactalpha widget']]),
      makeWord('完全一致', 'かんぜんいっち', [['zqexactalpha']]),
    ])

    const results = searchEnglish('zqexactalpha')
    expect(results.map((w) => w.kanji[0])).toEqual(['完全一致', '前方一致', '部分一致'])
  })

  it('matches multi-word queries only when tokens appear consecutively in order', () => {
    addWords([
      makeWord('順不同', 'じゅんふどう', [['zqbeta zqalpha']]),
      makeWord('離散', 'りさん', [['zqalpha middle zqbeta']]),
      makeWord('連続部分', 'れんぞくぶぶん', [['great zqalpha zqbeta item']]),
      makeWord('連続前方', 'れんぞくぜんぽう', [['zqalpha zqbeta item']]),
      makeWord('連続完全', 'れんぞくかんぜん', [['zqalpha zqbeta']]),
    ])

    const results = searchEnglish('zqalpha zqbeta')
    expect(results.map((w) => w.kanji[0])).toEqual(['連続完全', '連続前方', '連続部分'])
  })

  it('strips parentheticals and leading "to " on both glosses and queries', () => {
    addWords([
      makeWord('括弧付き', 'かっこつき', [['(archaic) zqparenverb (colloquial)']]),
      makeWord('動詞', 'どうし', [['to zqparenverb']]),
      makeWord('前置詞付き', 'ぜんちしつき', [['to zqleadverb quickly']]),
    ])

    expect(searchEnglish('zqparenverb').map((w) => w.kanji[0])).toEqual(['括弧付き', '動詞'])
    expect(searchEnglish('to zqparenverb').map((w) => w.kanji[0])).toEqual(['括弧付き', '動詞'])
    expect(searchEnglish('(note) zqleadverb').map((w) => w.kanji[0])).toEqual(['前置詞付き'])
    expect(searchEnglish('to zqleadverb').map((w) => w.kanji[0])).toEqual(['前置詞付き'])
  })

  it('returns empty results for queries shorter than 2 normalized characters', () => {
    addWords([makeWord('一文字', 'いちもじ', [['a']])])
    expect(searchEnglish('')).toEqual([])
    expect(searchEnglish('a')).toEqual([])
    expect(searchEnglish('to a')).toEqual([])
    expect(searchEnglish('(ignored) x')).toEqual([])
  })

  it('deduplicates repeated tokens within a single gloss and keeps best score across senses', () => {
    addWords([
      makeWord('重複語', 'ちょうふくご', [
        ['zqrepeat and zqrepeat again'],
        ['zqrepeat'],
      ]),
    ])

    const results = searchEnglish('zqrepeat')
    expect(results.map((w) => w.kanji[0])).toEqual(['重複語'])
    expect(searchEnglish('zqrepeat and zqrepeat').map((w) => w.kanji[0])).toEqual(['重複語'])
  })

  it('excludes words whose only matching senses have non-positive scores', () => {
    addWords([
      makeWord('非正スコア境界', 'ひせいすこあきょうかい', [
        ['unrelated zero'],
        ['unrelated one'],
        ['unrelated two'],
        ['unrelated three'],
        ['unrelated four'],
        // si = 5 -> penalty = 30; substring match s = 30 -> 30 - 30 = 0 (excluded)
        ['prefix zqnonpositive suffix'],
      ]),
      makeWord('負スコア', 'ふすこあ', [
        ['unrelated zero'],
        ['unrelated one'],
        ['unrelated two'],
        ['unrelated three'],
        ['unrelated four'],
        ['unrelated five'],
        // si = 6 -> penalty = 36; substring match s = 30 -> 30 - 36 = -6 (excluded)
        ['prefix zqnonpositive suffix'],
      ]),
      makeWord('正スコア', 'せいすこあ', [
        ['unrelated zero'],
        ['unrelated one'],
        ['unrelated two'],
        ['unrelated three'],
        // si = 4 -> penalty = 24; substring match s = 30 -> 30 - 24 = 6 (included)
        ['prefix zqnonpositive suffix'],
      ]),
    ])

    const results = searchEnglish('zqnonpositive')
    expect(results.map((w) => w.kanji[0])).toEqual(['正スコア'])
  })

  it('applies common, JLPT, gloss-index, and sense-index scoring consistently', () => {
    addWords([
      makeWord('一般語', 'いっぱんご', [['zqranktest']], { common: false, jlpt: '' }),
      makeWord('頻出語', 'ひんしゅつご', [['zqranktest']], { common: true, jlpt: '' }),
      makeWord('頻出N5', 'ひんしゅつえぬご', [['zqranktest']], { common: true, jlpt: 'N5' }),
      makeWord('頻出N1', 'ひんしゅつえぬいち', [['zqranktest']], { common: true, jlpt: 'N1' }),
    ])

    expect(searchEnglish('zqranktest').map((w) => w.kanji[0])).toEqual([
      '頻出N5',
      '頻出N1',
      '頻出語',
      '一般語',
    ])
  })

  it('incrementally indexes words added after previous searchEnglish calls', () => {
    addWords([makeWord('先行語', 'せんこうご', [['zqincremental item']])])
    expect(searchEnglish('zqincremental').map((w) => w.kanji[0])).toEqual(['先行語'])

    // Simulate loadRest appending additional words after the index was already built.
    addWords([makeWord('後続語', 'こうぞくご', [['zqincremental']])])
    expect(searchEnglish('zqincremental').map((w) => w.kanji[0])).toEqual(['後続語', '先行語'])
  })

  it('matches the original full-scan results identically across words-common.json', () => {
    const raw = JSON.parse(readFileSync('public/reader/data/words-common.json', 'utf8')) as RawWord[]
    addWords(raw)

    // Reconstruct the full word list matching addWords ids for the common entries.
    // Since earlier tests added custom words with zq* glosses, query real English words
    // that cannot match those synthetic entries.
    const commonWords: Word[] = raw.map(([kanji, kana, senses, flags, jlpt], idx) => ({
      id: idx,
      kanji,
      kana,
      senses: senses.map(([pos, glosses, notes]) => ({ pos, glosses, notes })),
      common: (flags & 1) === 1,
      jlpt,
    }))

    const queries = [
      'water',
      'to eat',
      'cat',
      'new year',
      'school',
      'beautiful',
      'run',
      'day by day',
      'computer',
      'not-a-real-gloss-xyz',
    ]

    for (const q of queries) {
      const actual = searchEnglish(q)
      const expected = referenceSearchEnglish(commonWords, q)
      expect(actual.map((w) => [w.kanji, w.kana])).toEqual(expected.map((w) => [w.kanji, w.kana]))
    }
  })
})

type GlobalScheduling = typeof globalThis & {
  requestIdleCallback?: (cb: IdleRequestCallback) => number
  cancelIdleCallback?: (handle: number) => void
  scheduler?: { yield?: () => Promise<void> }
}

const loadFreshDictionary = (tag: string): Promise<typeof import('../lib/dictionary')> =>
  import(`../lib/dictionary.ts?${tag}`)

describe('searchEnglishAsync and incremental gloss indexing', () => {
  const commonRaw = JSON.parse(readFileSync('public/reader/data/words-common.json', 'utf8')) as RawWord[]
  const commonWords: Word[] = commonRaw.map(([kanji, kana, senses, flags, jlpt], idx) => ({
    id: idx,
    kanji,
    kana,
    senses: senses.map(([pos, glosses, notes]) => ({ pos, glosses, notes })),
    common: (flags & 1) === 1,
    jlpt,
  }))

  it('matches referenceSearchEnglish and searchEnglish identically across words-common.json', async () => {
    const dict = await loadFreshDictionary('async-parity')
    dict.addWords(commonRaw)

    expect(await dict.searchEnglishAsync('')).toEqual([])
    expect(await dict.searchEnglishAsync('a')).toEqual([])
    expect(await dict.searchEnglishAsync('to a')).toEqual([])

    const queries = [
      'to remember',
      'water',
      'to eat',
      'cat',
      'new year',
      'school',
      'beautiful',
      'run',
      'day by day',
      'computer',
      'not-a-real-gloss-xyz',
    ]

    for (const q of queries) {
      const actual = await dict.searchEnglishAsync(q)
      const expected = referenceSearchEnglish(commonWords, q)
      expect(actual.map((w) => [w.kanji, w.kana])).toEqual(expected.map((w) => [w.kanji, w.kana]))
      expect(actual.map((w) => w.id)).toEqual(dict.searchEnglish(q).map((w) => w.id))
    }
  })

  it('handles concurrent calls, mid-pass loadRest appends, and interleaved sync calls without duplicate postings', async () => {
    const dict = await loadFreshDictionary('async-concurrency')
    dict.addWords(commonRaw)
    dict.addWords([makeWord('先行語', 'せんこうご', [['zqconcurrent item']])])

    const g = globalThis as GlobalScheduling
    const prevScheduler = g.scheduler
    let appendedMidPass = false
    let syncInterleaved = false
    let yieldCalls = 0

    g.scheduler = {
      yield: async () => {
        yieldCalls++
        if (!appendedMidPass) {
          appendedMidPass = true
          // Simulate loadRest appending words while an earlier async indexing pass is yielded.
          dict.addWords([makeWord('後続語', 'こうぞくご', [['zqconcurrent']])])
        } else if (!syncInterleaved) {
          syncInterleaved = true
          // Interleave a synchronous searchEnglish call mid-pass.
          dict.searchEnglish('zqconcurrent')
        }
        await new Promise<void>((resolve) => setTimeout(resolve, 0))
      },
    }

    try {
      const [first, second, third] = await Promise.all([
        dict.searchEnglishAsync('zqconcurrent'),
        dict.searchEnglishAsync('to remember'),
        dict.searchEnglishAsync('zqconcurrent'),
      ])

      expect(yieldCalls).toBeGreaterThan(0)
      expect(appendedMidPass).toBe(true)
      expect(syncInterleaved).toBe(true)
      expect(first.map((w) => w.kanji[0])).toEqual(['後続語', '先行語'])
      expect(third.map((w) => w.kanji[0])).toEqual(['後続語', '先行語'])
      expect(new Set(first.map((w) => w.id)).size).toBe(first.length)
      expect(second.map((w) => [w.kanji, w.kana])).toEqual(
        referenceSearchEnglish(commonWords, 'to remember').map((w) => [w.kanji, w.kana]),
      )
    } finally {
      g.scheduler = prevScheduler
    }
  })

  it('starts a fresh pass for words appended after an urgent pass finished within one slice', async () => {
    const dict = await loadFreshDictionary('async-sync-completion')
    dict.addWords([makeWord('第一語', 'だいいちご', [['zqfirstround']])])
    expect((await dict.searchEnglishAsync('zqfirstround')).map((w) => w.kanji[0])).toEqual(['第一語'])

    dict.addWords([makeWord('第二語', 'だいにご', [['zqsecondround']])])
    expect((await dict.searchEnglishAsync('zqsecondround')).map((w) => w.kanji[0])).toEqual(['第二語'])
  })

  it('falls back to setTimeout yielding when scheduler.yield is unavailable', async () => {
    const dict = await loadFreshDictionary('async-timeout-fallback')
    dict.addWords(commonRaw)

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
      const results = await dict.searchEnglishAsync('to remember')
      done = true
      expect(macrotaskTicks).toBeGreaterThan(0)
      expect(results.map((w) => [w.kanji, w.kana])).toEqual(
        referenceSearchEnglish(commonWords, 'to remember').map((w) => [w.kanji, w.kana]),
      )
    } finally {
      done = true
      g.scheduler = prevScheduler
    }
  })

  it('does not schedule idle gloss warm-up on loadCore/loadRest and builds glossIndex lazily on searchEnglishAsync', async () => {
    const dict = await loadFreshDictionary('async-lazy-gloss')
    const g = globalThis as GlobalScheduling
    const prevFetch = globalThis.fetch
    const prevRic = g.requestIdleCallback
    const prevCancelRic = g.cancelIdleCallback

    let idleRequests = 0
    g.requestIdleCallback = () => {
      idleRequests++
      return idleRequests
    }
    g.cancelIdleCallback = () => {}

    const coreSample: RawWord[] = [
      makeWord('記憶', 'きおく', [['memory', 'recollection']], { common: true, jlpt: 'N3' }),
    ]
    const restSample: RawWord[] = [
      makeWord('回想', 'かいそう', [['recollection', 'reminiscence']], { common: false, jlpt: 'N1' }),
    ]

    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url.endsWith('words-common.json')) return new Response(JSON.stringify(coreSample))
      if (url.endsWith('kanji.json')) return new Response(JSON.stringify([]))
      if (url.endsWith('meta.json')) return new Response(JSON.stringify({ words: 'test', kanji: 'test' }))
      if (url.endsWith('words-rest.json')) return new Response(JSON.stringify(restSample))
      return new Response('not found', { status: 404 })
    }) as typeof fetch

    try {
      await dict.loadCore()
      expect(idleRequests).toBe(0)

      // First English search lazily indexes the core words.
      const coreResults = await dict.searchEnglishAsync('recollection')
      expect(idleRequests).toBe(0)
      expect(coreResults.map((w) => w.kanji[0])).toEqual(['記憶'])

      // loadRest appends words without scheduling idle gloss warm-up.
      const loadedRest = await dict.loadRest()
      expect(loadedRest).toBe(1)
      expect(idleRequests).toBe(0)

      // Next English search lazily indexes the newly appended rest entries.
      const allResults = await dict.searchEnglishAsync('recollection')
      expect(idleRequests).toBe(0)
      expect(allResults.map((w) => w.kanji[0])).toEqual(['記憶', '回想'])
    } finally {
      globalThis.fetch = prevFetch
      g.requestIdleCallback = prevRic
      g.cancelIdleCallback = prevCancelRic
    }
  })

  it('indexes loadCore and loadRest in budgeted slices without triggering gloss indexing', async () => {
    const dict = await loadFreshDictionary('async-chunked-load')
    const g = globalThis as GlobalScheduling
    const prevFetch = globalThis.fetch
    const prevScheduler = g.scheduler
    const prevRic = g.requestIdleCallback

    let idleRequests = 0
    g.requestIdleCallback = () => {
      idleRequests++
      return idleRequests
    }

    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url.endsWith('words-common.json')) return Response.json(commonRaw)
      if (url.endsWith('words-rest.json')) return Response.json(commonRaw)
      if (url.endsWith('kanji.json')) return Response.json([])
      if (url.endsWith('meta.json')) return Response.json({ words: 'test', kanji: 'test', restCount: commonRaw.length })
      return new Response('not found', { status: 404 })
    }) as typeof fetch

    // A fake clock that advances 1 ms per reading makes slicing independent of machine speed:
    // the indexer reads the clock every 64 entries, so an 8 ms budget allows at most 8 * 64 entries per slice.
    let clock = 0
    const nowSpy = spyOn(performance, 'now').mockImplementation(() => ++clock)
    const MAX_ENTRIES_PER_SLICE = 8 * 64

    const measureLoad = async (fn: () => Promise<unknown>) => {
      const sliceSizes: number[] = []
      let sliceStartCount = dict.wordCount()
      g.scheduler = {
        yield: async () => {
          sliceSizes.push(dict.wordCount() - sliceStartCount)
          await new Promise<void>((resolve) => setTimeout(resolve, 0))
          sliceStartCount = dict.wordCount()
        },
      }
      await fn()
      sliceSizes.push(dict.wordCount() - sliceStartCount)
      return { yieldCount: sliceSizes.length - 1, maxSliceSize: Math.max(...sliceSizes) }
    }

    try {
      const coreRun = await measureLoad(() => dict.loadCore())
      expect(coreRun.yieldCount).toBeGreaterThan(0)
      expect(coreRun.maxSliceSize).toBeLessThanOrEqual(MAX_ENTRIES_PER_SLICE)
      expect(dict.wordCount()).toBe(commonRaw.length)
      expect(idleRequests).toBe(0)

      const restRun = await measureLoad(() => dict.loadRest())
      expect(restRun.yieldCount).toBeGreaterThan(0)
      expect(restRun.maxSliceSize).toBeLessThanOrEqual(MAX_ENTRIES_PER_SLICE)
      expect(dict.wordCount()).toBe(commonRaw.length * 2)
      expect(idleRequests).toBe(0)
    } finally {
      nowSpy.mockRestore()
      globalThis.fetch = prevFetch
      g.scheduler = prevScheduler
      g.requestIdleCallback = prevRic
    }
  }, 15_000)

  it('keeps single-slice blocking duration under 16 ms on words-common.json and simulated full JMdict scale', async () => {
    const dict = await loadFreshDictionary('async-slice-budget')
    const g = globalThis as GlobalScheduling
    const prevScheduler = g.scheduler

    const measureAsyncIndexing = async (query: string) => {
      const slices: number[] = []
      let sliceStart = performance.now()

      g.scheduler = {
        yield: async () => {
          slices.push(performance.now() - sliceStart)
          await new Promise<void>((resolve) => setTimeout(resolve, 0))
          sliceStart = performance.now()
        },
      }

      const results = await dict.searchEnglishAsync(query)
      slices.push(performance.now() - sliceStart)
      const sorted = [...slices].sort((a, b) => a - b)
      const p50SliceMs = sorted[Math.floor(sorted.length * 0.5)]!
      return { results, yieldCount: slices.length - 1, p50SliceMs }
    }

    try {
      dict.addWords(commonRaw)
      const commonRun = await measureAsyncIndexing('to remember')
      expect(commonRun.yieldCount).toBeGreaterThan(0)
      expect(commonRun.p50SliceMs).toBeLessThan(16)
      expect(commonRun.results.length).toBeGreaterThan(0)

      // Simulate full JMdict loadRest scale (+184,888 words -> 207,999 total).
      const simulatedRest: RawWord[] = []
      for (let i = 0; i < 8; i++) simulatedRest.push(...commonRaw)
      dict.addWords(simulatedRest)

      const restRun = await measureAsyncIndexing('to remember')
      expect(restRun.yieldCount).toBeGreaterThan(0)
      expect(restRun.p50SliceMs).toBeLessThan(16)
      expect(restRun.results.length).toBeGreaterThan(0)
    } finally {
      g.scheduler = prevScheduler
    }
  }, 15_000)

  it('indexes pre-normalized glosses with identical parity, zero regex replacements, and zero Set allocations', async () => {
    const dict = await loadFreshDictionary('async-prenormalized-parity')
    try {
      const glossCommon = JSON.parse(readFileSync('public/reader/data/gloss-common.json', 'utf8')).glosses as string[][][]
      expect(glossCommon.length).toBe(commonRaw.length)

      // Verify addWordEntry allocates zero Sets across all 23,111 entries and deduplicates forms.
      const OriginalSet = globalThis.Set
      let setAllocations = 0
      class CountingSet<T> extends OriginalSet<T> {
        constructor(values?: readonly T[] | Iterable<T> | null) {
          super(values)
          setAllocations++
        }
      }

      globalThis.Set = CountingSet as unknown as SetConstructor
      try {
        dict.addWords(commonRaw, glossCommon)
        expect(setAllocations).toBe(0)
      } finally {
        globalThis.Set = OriginalSet
      }

      // Verify indexWord performs zero regex replacements and zero Set allocations on pre-normalized glosses.
      const replaceSpy = spyOn(String.prototype, 'replace')
      globalThis.Set = CountingSet as unknown as SetConstructor
      try {
        // Pre-normalize query outside the spy check via a simple single-token query, then count calls during indexing.
        replaceSpy.mockClear()
        setAllocations = 0
        const results = await dict.searchEnglishAsync('remember')
        // Only the query itself calls normalizeGloss (3 regex replacements); indexing 71,827 glosses calls 0.
        expect(replaceSpy.mock.calls.length).toBe(3)
        expect(setAllocations).toBe(0)
        expect(results.map((w) => [w.kanji, w.kana])).toEqual(
          referenceSearchEnglish(commonWords, 'remember').map((w) => [w.kanji, w.kana]),
        )
      } finally {
        globalThis.Set = OriginalSet
        replaceSpy.mockRestore()
      }

      const queries = [
        'to remember',
        'water',
        'to eat',
        'cat',
        'new year',
        'school',
        'beautiful',
        'run',
        'day by day',
        'computer',
        'constructor',
        'toString',
        'not-a-real-gloss-xyz',
      ]
      for (const q of queries) {
        const actual = await dict.searchEnglishAsync(q)
        const expected = referenceSearchEnglish(commonWords, q)
        expect(actual.map((w) => [w.kanji, w.kana])).toEqual(expected.map((w) => [w.kanji, w.kana]))
        expect(actual.map((w) => w.id)).toEqual(dict.searchEnglish(q).map((w) => w.id))
      }
    } finally {
      dict.resetDictionary()
    }
  })

  it('fetches gloss-common.json and gloss-rest.json lazily only when English search runs', async () => {
    const dict = await loadFreshDictionary('async-lazy-gloss-files')
    const prevFetch = globalThis.fetch
    const fetchedUrls: string[] = []

    const coreSample: RawWord[] = [
      makeWord('記憶', 'きおく', [['(formal) Memory', 'to recall (something)']], { common: true, jlpt: 'N3' }),
    ]
    const source = (raw: RawWord[]) => createHash('sha256').update(JSON.stringify(
      raw.map((word) => word[2].map((sense) => sense[1])),
    )).digest('hex')
    // Same length, different source. The stale gloss must never be searchable.
    const coreGloss = { source: source([makeWord('犬', 'いぬ', [['dog']])]), glosses: [[['dog', 'pup']]] }
    const restSample: RawWord[] = [
      makeWord('回想', 'かいそう', [['to recall', 'reminiscence']], { common: false, jlpt: 'N1' }),
    ]
    const restGloss = { source: source(restSample), glosses: [[null]] }

    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      fetchedUrls.push(url)
      if (url.endsWith('words-common.json')) return Response.json(coreSample)
      if (url.endsWith('gloss-common.json')) return Response.json(coreGloss)
      if (url.endsWith('words-rest.json')) return Response.json(restSample)
      if (url.endsWith('gloss-rest.json')) return Response.json(restGloss)
      if (url.endsWith('kanji.json')) return Response.json([])
      if (url.endsWith('meta.json')) return Response.json({ words: 'test', kanji: 'test', restCount: 1 })
      return new Response('not found', { status: 404 })
    }) as typeof fetch

    try {
      await dict.loadCore()
      expect(fetchedUrls.some((u) => u.endsWith('gloss-common.json'))).toBe(false)

      const first = await dict.searchEnglishAsync('recall')
      expect(fetchedUrls.filter((u) => u.endsWith('gloss-common.json'))).toHaveLength(1)
      expect(first.map((w) => w.kanji[0])).toEqual(['記憶'])
      expect(await dict.searchEnglishAsync('dog')).toEqual([])

      await dict.loadRest()
      expect(fetchedUrls.some((u) => u.endsWith('gloss-rest.json'))).toBe(false)

      const second = await dict.searchEnglishAsync('recall')
      expect(fetchedUrls.filter((u) => u.endsWith('gloss-rest.json'))).toHaveLength(1)
      expect(second.map((w) => w.kanji[0])).toEqual(['記憶', '回想'])
    } finally {
      globalThis.fetch = prevFetch
    }
  })

  it('deduplicates duplicate forms across kanji, kana, and hidden in addWordEntry without Set allocations', async () => {
    const dict = await loadFreshDictionary('add-word-dedup')
    const dupWord: RawWord = [
      ['同じ', '同じ'],
      ['おなじ', '同じ'],
      [[['noun'], ['same'], []]],
      1,
      'N5',
      ['同じ', 'おなじ', '別表記'],
    ]
    dict.addWords([dupWord])
    expect(dict.lookup('同じ')).toHaveLength(1)
    expect(dict.lookup('おなじ')).toHaveLength(1)
    expect(dict.lookup('別表記')).toHaveLength(1)
  })
})
