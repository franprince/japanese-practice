import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'bun:test'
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
