// Builds the static data the app loads at runtime:
//  public/reader/dict/*               kuromoji's IPADIC tokenizer dictionary
//  public/reader/data/words-*.json    JMdict entries [kanji[], kana[], senses, flags, jlpt, searchOnly[]?]
//                              where senses = [[pos labels], [glosses], [notes]]
//                              and flags bit 1 = common word
//  public/reader/data/gloss-*.json    pre-normalized trimmed English glosses parallel to words-*.json
//  public/reader/data/kanji.json      KANJIDIC2 joyo kanji [char, meanings, onyomi, kunyomi, strokes, grade, jlpt]
//  public/reader/data/strokes/*.json  KanjiVG stroke paths sharded by codePointAt(0) % 64 { char: [path, ...] }
//
// Words come from the official JMdict_e (English) file of the EDRDG when it is
// at data-src/reader/JMdict_e.gz (or $JMDICT_PATH). With JMDICT_DOWNLOAD=1 the
// file is downloaded over HTTPS ($JMDICT_URL) and verified against a pinned
// SHA-256 digest ($JMDICT_SHA256) before writing to disk. Otherwise the JMdict
// common-word subset bundled in the kotobako-data npm package is used.
import { createHash, timingSafeEqual } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { POS_LABELS } from './jmdict-labels.mjs'
import { parseJMdict } from './jmdict.mjs'

export const DEFAULT_JMDICT_URL = 'https://www.edrdg.org/pub/Nihongo/JMdict_e.gz'
// SHA-256 of EDRDG JMdict_e.gz snapshot (override via JMDICT_SHA256 env var when updating).
export const DEFAULT_JMDICT_SHA256 = 'a013cb152c73a45d324b9eaa503d8a7563929140bf55b2ade6f445bc4a746873'
export const MAX_COMPRESSED_BYTES = 32 * 1024 * 1024
export const MAX_DECOMPRESSED_BYTES = 128 * 1024 * 1024
export const DOWNLOAD_TIMEOUT_MS = 30_000
const MAX_REDIRECTS = 5
const SHA256_HEX_RE = /^[0-9a-f]{64}$/i
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])

export function validateJMdictUrl(rawUrl) {
  let parsed
  try {
    parsed = new URL(rawUrl)
  } catch {
    throw new Error(`Invalid JMdict URL: ${rawUrl}`)
  }
  if (parsed.protocol !== 'https:') {
    throw new Error(`JMdict download URL must use https: protocol (got ${parsed.protocol})`)
  }
  return parsed
}

export function normalizeExpectedSha256(expectedSha256) {
  if (typeof expectedSha256 !== 'string' || !SHA256_HEX_RE.test(expectedSha256.trim())) {
    throw new Error('Expected JMdict SHA-256 digest must be a 64-character hex string')
  }
  return expectedSha256.trim().toLowerCase()
}

export function verifySha256(buffer, expectedSha256) {
  const expected = normalizeExpectedSha256(expectedSha256)
  const actual = createHash('sha256').update(buffer).digest('hex')
  const expectedBytes = Buffer.from(expected, 'hex')
  const actualBytes = Buffer.from(actual, 'hex')
  if (!timingSafeEqual(actualBytes, expectedBytes)) {
    throw new Error(`JMdict SHA-256 mismatch: expected ${expected}, got ${actual}`)
  }
  return actual
}

export async function readBoundedResponseBody(res, maxBytes = MAX_COMPRESSED_BYTES) {
  const contentLengthHeader = res.headers?.get?.('content-length')
  if (contentLengthHeader !== null && contentLengthHeader !== undefined && contentLengthHeader !== '') {
    const contentLength = Number(contentLengthHeader)
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      await res.body?.cancel?.()
      throw new Error(`JMdict download exceeds maximum size of ${maxBytes} bytes (Content-Length: ${contentLength})`)
    }
  }

  if (!res.body) {
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.byteLength > maxBytes) {
      throw new Error(`JMdict download exceeds maximum size of ${maxBytes} bytes`)
    }
    return buf
  }

  const reader = res.body.getReader()
  const chunks = []
  let totalBytes = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      totalBytes += value.byteLength
      if (totalBytes > maxBytes) {
        await reader.cancel()
        throw new Error(`JMdict download exceeds maximum size of ${maxBytes} bytes`)
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock?.()
  }
  return Buffer.concat(chunks, totalBytes)
}

export async function downloadJMdict({
  url = DEFAULT_JMDICT_URL,
  expectedSha256 = DEFAULT_JMDICT_SHA256,
  destPath,
  fetchImpl = fetch,
  timeoutMs = DOWNLOAD_TIMEOUT_MS,
  maxCompressedBytes = MAX_COMPRESSED_BYTES,
}) {
  let currentUrl = validateJMdictUrl(url)
  const normalizedSha256 = normalizeExpectedSha256(expectedSha256)

  let res
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
    res = await fetchImpl(currentUrl.toString(), {
      signal: AbortSignal.timeout(timeoutMs),
      redirect: 'manual',
    })
    if (REDIRECT_STATUSES.has(res.status)) {
      const location = res.headers?.get?.('location')
      await res.body?.cancel?.()
      if (!location) {
        throw new Error(`HTTP ${res.status} redirect without Location header`)
      }
      if (redirects === MAX_REDIRECTS) {
        throw new Error(`Too many redirects (>${MAX_REDIRECTS}) while downloading JMdict`)
      }
      currentUrl = validateJMdictUrl(new URL(location, currentUrl).toString())
      continue
    }
    break
  }

  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  if (res.url) {
    validateJMdictUrl(res.url)
  }

  const bytes = await readBoundedResponseBody(res, maxCompressedBytes)
  const digest = verifySha256(bytes, normalizedSha256)

  mkdirSync(dirname(destPath), { recursive: true })
  const tmpPath = `${destPath}.tmp.${process.pid}.${Date.now()}`
  try {
    writeFileSync(tmpPath, bytes)
    renameSync(tmpPath, destPath)
  } catch (err) {
    rmSync(tmpPath, { force: true })
    throw err
  }
  return { bytes: bytes.byteLength, sha256: digest }
}

export function decompressJMdict(path, maxOutputLength = MAX_DECOMPRESSED_BYTES) {
  return gunzipSync(readFileSync(path), { maxOutputLength }).toString('utf8')
}

/**
 * Normalizes an English gloss string using the exact rules of `normalizeGloss` in
 * `src/features/reader/lib/dictionary.ts`, returning the trimmed result (without outer spaces).
 */
export function normalizeGlossTrimmed(g) {
  return g
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/^\s*to\s+/, '')
    .replace(/[^\p{L}\p{N}'-]+/gu, ' ')
    .trim()
}

/**
 * Builds deterministic pre-normalized gloss arrays parallel to raw word tuples:
 * each word maps to `senses[si][gi]` containing trimmed normalized gloss strings.
 */
export function buildPreNormalizedGlosses(rawWords) {
  return rawWords.map((word) => word[2].map((sense) => sense[1].map(normalizeGlossTrimmed)))
}

// The word and gloss files can be cached independently across deployments.
function glossFile(rawWords) {
  const original = rawWords.map((word) => word[2].map((sense) => sense[1]))
  const source = createHash('sha256').update(JSON.stringify(original)).digest('hex')
  return JSON.stringify({ source, glosses: buildPreNormalizedGlosses(rawWords) })
}

async function main() {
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
        .filter(
          (w) => w.length > 2 && !['the', 'and', 'for', 'one', "one's", 'etc', 'something', 'someone'].includes(w),
        ),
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
    const { date, entries } = parseJMdict(decompressJMdict(path))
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

  const jmdictUrl = process.env.JMDICT_URL ?? DEFAULT_JMDICT_URL
  const jmdictSha256 = process.env.JMDICT_SHA256 ?? DEFAULT_JMDICT_SHA256
  const jmdictPath = process.env.JMDICT_PATH ?? join(root, 'data-src', 'reader', 'JMdict_e.gz')

  if (process.env.JMDICT_DOWNLOAD === '1') {
    try {
      await downloadJMdict({
        url: jmdictUrl,
        expectedSha256: jmdictSha256,
        destPath: jmdictPath,
      })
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
  writeFileSync(join(out, 'gloss-common.json'), glossFile(common))
  writeFileSync(join(out, 'gloss-rest.json'), glossFile(rest))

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
    JSON.stringify({
      words: source,
      kanji: `KANJIDIC2 / KanjiVG (${bundled.version.split(' / ')[1]})`,
      restCount: rest.length,
    }),
  )

  console.log(`data: ${common.length} common + ${rest.length} other words from ${source}; ${kanji.length} kanji`)
}

const isDirectRun =
  import.meta.main ?? (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url))

if (isDirectRun) {
  await main()
}
