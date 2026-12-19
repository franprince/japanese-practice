import fs from "node:fs"
import path from "node:path"
import { toHiragana } from "wanakana"
import type { KanjiEntry } from "../src/types/japanese"

export type ReaderKanjiTuple = [
  char: string,
  meanings: string[],
  onyomi: string[],
  kunyomi: string[],
  strokeCount: number,
  grade: number | null,
  jlpt: string,
]

export type JlptTag = "jlpt-n5" | "jlpt-n4" | "jlpt-n3" | "jlpt-n2" | "jlpt-n1"

const COUNTER_PREFIX = /^counter\b/i

export function deriveMeaningEn(meanings: readonly string[]): string {
  const cleaned = meanings.map(meaning => meaning.trim()).filter(Boolean)
  if (!cleaned.length) {
    throw new Error("KANJIDIC2 entry is missing English meanings")
  }
  const preferred = cleaned.find(
    meaning => !meaning.startsWith("-") && !meaning.endsWith("-") && !COUNTER_PREFIX.test(meaning),
  )
  return preferred ?? cleaned[0]!
}

function cleanReading(raw: string): string {
  return toHiragana(raw.replace(/[.-]/g, "").trim())
}

export function deriveReading(
  onyomi: readonly string[],
  kunyomi: readonly string[],
): string {
  const nonAffixKun = kunyomi.find(r => !r.startsWith("-") && !r.endsWith("-"))
  const candidates = [nonAffixKun, ...kunyomi, ...onyomi].filter(
    (value): value is string => Boolean(value),
  )
  for (const candidate of candidates) {
    const cleaned = cleanReading(candidate)
    if (cleaned) return cleaned
  }
  throw new Error("KANJIDIC2 entry is missing usable readings")
}

export function resolveJlptLevel(
  char: string,
  kanjidicJlpt: string,
  n3Set: ReadonlySet<string>,
): JlptTag {
  const normalized = kanjidicJlpt.trim().toUpperCase()
  if (normalized === "N5") return "jlpt-n5"
  if (normalized === "N4") return "jlpt-n4"
  if (normalized === "N3") return "jlpt-n3"
  if (normalized === "N2") return n3Set.has(char) ? "jlpt-n3" : "jlpt-n2"
  return "jlpt-n1"
}

export function buildKanjiRecords(
  readerKanji: readonly ReaderKanjiTuple[],
  n3Chars: readonly string[],
  spanishGlosses: Readonly<Record<string, string>>,
): KanjiEntry[] {
  const n3Set = new Set(n3Chars)
  return readerKanji.map(([char, meanings, onyomi, kunyomi, _strokeCount, _grade, jlpt]) => {
    const meaningEn = deriveMeaningEn(meanings)
    const reading = deriveReading(onyomi, kunyomi)
    const resolvedJlpt = resolveJlptLevel(char, jlpt ?? "", n3Set)
    const meaningEs = spanishGlosses[char]?.trim()

    const entry: KanjiEntry = {
      char,
      meaning_en: meaningEn,
      ...(meaningEs ? { meaning_es: meaningEs } : {}),
      reading,
      jlpt: resolvedJlpt,
    }
    return entry
  })
}

export async function buildKanjiSet(baseDir: string = process.cwd()): Promise<{
  outputPath: string
  versionUsed: string
  entries: KanjiEntry[]
}> {
  const readerKanjiPath = path.join(baseDir, "public", "reader", "data", "kanji.json")
  if (!fs.existsSync(readerKanjiPath)) {
    throw new Error(
      `Missing ${readerKanjiPath}. Run "bun run reader:data" before building kanji datasets.`,
    )
  }

  const dataDir = path.join(baseDir, "data")
  const n3Path = path.join(dataDir, "kanji-jlpt-n3.json")
  const spanishGlossesPath = path.join(dataDir, "kanji-glosses-es.json")

  const [readerRaw, n3Raw, spanishRaw] = await Promise.all([
    fs.promises.readFile(readerKanjiPath, "utf8"),
    fs.promises.readFile(n3Path, "utf8"),
    fs.promises.readFile(spanishGlossesPath, "utf8"),
  ])

  const readerKanji = JSON.parse(readerRaw) as ReaderKanjiTuple[]
  const n3Chars = JSON.parse(n3Raw) as string[]
  const spanishGlosses = JSON.parse(spanishRaw) as Record<string, string>

  const entries = buildKanjiRecords(readerKanji, n3Chars, spanishGlosses)
  const versionUsed = process.env.KANJISET_VERSION?.trim() || "v1"
  const outputPath = path.join(dataDir, `kanjiset-${versionUsed}.json`)

  await fs.promises.mkdir(dataDir, { recursive: true })
  await fs.promises.writeFile(outputPath, `${JSON.stringify(entries, null, 2)}\n`, "utf8")

  const countsByLevel = entries.reduce<Record<string, number>>((acc, entry) => {
    const key = entry.jlpt ?? "none"
    acc[key] = (acc[key] ?? 0) + 1
    return acc
  }, {})
  const withSpanish = entries.filter(entry => Boolean(entry.meaning_es)).length

  console.log("=== Kanji Dataset Build (Offline KANJIDIC2) ===")
  console.log(`Output: ${outputPath} (version: ${versionUsed}, total: ${entries.length})`)
  console.log(
    `Levels → N5: ${countsByLevel["jlpt-n5"] ?? 0} | N4: ${countsByLevel["jlpt-n4"] ?? 0} | ` +
      `N3: ${countsByLevel["jlpt-n3"] ?? 0} | N2: ${countsByLevel["jlpt-n2"] ?? 0} | N1: ${countsByLevel["jlpt-n1"] ?? 0}`,
  )
  console.log(`Curated Spanish glosses: ${withSpanish}/${entries.length}`)

  return { outputPath, versionUsed, entries }
}

if (import.meta.main) {
  buildKanjiSet().catch(err => {
    console.error("Failed to build kanjiset", err)
    process.exit(1)
  })
}
