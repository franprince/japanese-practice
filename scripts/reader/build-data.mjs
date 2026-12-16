// Builds the static data the app loads at runtime:
//  public/reader/dict/*               kuromoji's IPADIC tokenizer dictionary
//  public/reader/data/words-*.json    JMdict entries [kanji[], kana[], senses, flags, jlpt, searchOnly[]?]
//                              where senses = [[pos labels], [glosses], [notes]]
//                              and flags bit 1 = common word
//  public/reader/data/kanji.json      KANJIDIC2 joyo kanji [char, meanings, onyomi, kunyomi, strokes, grade, jlpt]
//  public/reader/data/strokes/*.json  KanjiVG stroke paths sharded by codePointAt(0) % 64 { char: [path, ...] }
//
// Words come from the official JMdict_e (English) file of the EDRDG when it is
// at data-src/reader/JMdict_e.gz (or $JMDICT_PATH). With JMDICT_DOWNLOAD=1 the
// latest release is downloaded there first, as the Vercel and GitHub Pages
// builds do. Otherwise the JMdict common-word subset bundled in the
// kotobako-data npm package is used.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { POS_LABELS } from './jmdict-labels.mjs'
import { parseJMdict } from './jmdict.mjs'

const require = createRequire(import.meta.url)
// Ported from Nihongo Rubi; output goes under public/reader so it doesn't mix with the practice data.
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const out = join(root, 'public', 'reader', 'data')
mkdirSync(out, { recursive: true })

cpSync(join(dirname(require.resolve('kuromoji/package.json')), 'dict'), join(root, 'public', 'reader', 'dict'), {
  recursive: true,
})

const bundled = JSON.parse(readFileSync(require.resolve('kotobako-data/kotobako-static.json'), 'utf8'))
const COMMON = 1

// JLPT levels from the bundled lists, keyed by written form and reading.
const jlpt = new Map()
for (const v of bundled.datasets.vocab) {
  if (!v.jlpt) continue
  for (const w of [v.word, v.altWord]) if (w) jlpt.set(`${w}\t${v.reading}`, v.jlpt)
}

// Some JLPT list rows that kotobako-data could not match to a JMdict entry (ids vocab_waller_*) are
// words the list writes in kana and JMdict in kanji: はく, N5, "to put on (items below your waist)",
// is 履く. Each passes its level on to the one kanji word read the same way whose glosses share the
// most words with it, unless that word has a level of its own.
const UNMATCHED = 'vocab_waller_'
const passedOn = new Map()
const glossWords = (meanings) =>
  new Set(
    meanings
      .join(' ')
      .toLowerCase()
      .replace(/\([^)]*\)/g, ' ')
      .split(/[^a-z']+/)
      .filter((w) => w.length > 2 && !['the', 'and', 'for', 'one', "one's", 'etc', 'something', 'someone'].includes(w)),
  )
const kanjiWords = new Map()
for (const v of bundled.datasets.vocab) {
  if (v.id.startsWith(UNMATCHED) || v.word === v.reading) continue
  kanjiWords.set(v.reading, [...(kanjiWords.get(v.reading) ?? []), v])
}
for (const row of bundled.datasets.vocab) {
  if (!row.id.startsWith(UNMATCHED) || row.word !== row.reading || !row.jlpt) continue
  const want = glossWords(row.meanings)
  const [best, next] = (kanjiWords.get(row.reading) ?? [])
    .map((v) => ({ v, shared: [...glossWords(v.meanings)].filter((w) => want.has(w)).length }))
    .sort((a, b) => b.shared - a.shared)
  if (!best?.shared || next?.shared === best.shared || best.v.jlpt) continue
  passedOn.set(best.v.id, row.jlpt)
  for (const w of [best.v.word, best.v.altWord]) if (w) jlpt.set(`${w}\t${row.reading}`, row.jlpt)
  console.log(`jlpt: ${row.reading} (${row.jlpt}) → ${best.v.word}`)
}
const jlptOf = (kanji, kana) => {
  for (const r of kana) {
    for (const k of kanji.length ? kanji : [r]) {
      const level = jlpt.get(`${k}\t${r}`)
      if (level) return level
    }
  }
  return ''
}

function fromJMdict(path) {
  const { date, entries } = parseJMdict(gunzipSync(readFileSync(path)).toString('utf8'))
  return {
    source: `JMdict_e ${date} (EDRDG)`,
    words: entries.map((e) => [
      e.kanji,
      e.kana,
      e.senses.map((s) => [s.pos, s.gloss, s.notes]),
      e.common ? COMMON : 0,
      jlptOf(e.kanji, e.kana),
      ...(e.hidden.length ? [e.hidden] : []),
    ]),
  }
}

function fromBundled() {
  const seen = new Set()
  const words = []
  for (const v of bundled.datasets.vocab) {
    const kanji = [v.word, v.altWord].filter((w) => w && w !== v.reading)
    const key = [...kanji, v.reading, v.meanings.join('|')].join('\t')
    if (seen.has(key)) continue
    seen.add(key)
    const pos = v.pos ? v.pos.split(' · ').map((p) => POS_LABELS[p] ?? p) : []
    words.push([kanji, [v.reading], [[pos, v.meanings, []]], COMMON, v.jlpt ?? passedOn.get(v.id) ?? ''])
  }
  return { source: `JMdict common subset (jmdict-simplified ${bundled.version.split(' ')[0]})`, words }
}

const JMDICT_URL = 'http://ftp.edrdg.org/pub/Nihongo/JMdict_e.gz'
const jmdictPath = process.env.JMDICT_PATH ?? join(root, 'data-src', 'reader', 'JMdict_e.gz')

if (process.env.JMDICT_DOWNLOAD === '1') {
  try {
    const res = await fetch(JMDICT_URL)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    mkdirSync(dirname(jmdictPath), { recursive: true })
    writeFileSync(jmdictPath, Buffer.from(await res.arrayBuffer()))
  } catch (err) {
    console.warn(`JMdict download failed (${err.cause?.message ?? err.message}); using what is available locally`)
  }
}
const { source, words } = existsSync(jmdictPath) ? fromJMdict(jmdictPath) : fromBundled()

// Common words load first; the rest of JMdict streams in afterwards.
const common = words.filter((w) => w[3] & COMMON)
const rest = words.filter((w) => !(w[3] & COMMON))
writeFileSync(join(out, 'words-common.json'), JSON.stringify(common))
writeFileSync(join(out, 'words-rest.json'), JSON.stringify(rest))

const { kanji } = bundled.datasets
writeFileSync(
  join(out, 'kanji.json'),
  JSON.stringify(kanji.map((k) => [k.char, k.meanings, k.onyomi, k.kunyomi, k.strokeCount, k.grade, k.jlpt ?? ''])),
)
const STROKE_BUCKET_COUNT = 64
const strokesDir = join(out, 'strokes')
rmSync(join(out, 'strokes.json'), { force: true })
rmSync(strokesDir, { recursive: true, force: true })
mkdirSync(strokesDir, { recursive: true })

const strokeBuckets = Array.from({ length: STROKE_BUCKET_COUNT }, () => ({}))
for (const k of kanji) {
  const codePoint = k.char.codePointAt(0)
  if (codePoint === undefined) continue
  strokeBuckets[codePoint % STROKE_BUCKET_COUNT][k.char] = k.strokes
}
for (let bucket = 0; bucket < STROKE_BUCKET_COUNT; bucket++) {
  writeFileSync(join(strokesDir, `${bucket}.json`), JSON.stringify(strokeBuckets[bucket]))
}
writeFileSync(
  join(out, 'meta.json'),
  JSON.stringify({ words: source, kanji: `KANJIDIC2 / KanjiVG (${bundled.version.split(' / ')[1]})` }),
)

console.log(`data: ${common.length} common + ${rest.length} other words from ${source}; ${kanji.length} kanji`)
