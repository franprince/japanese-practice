import fs from "node:fs"
import path from "node:path"
import type { KanjiEntry } from "../src/types/japanese"

export const KANJI_LEVELS = ["n5", "n4", "n3", "n2", "n1"] as const
export type KanjiLevel = (typeof KANJI_LEVELS)[number]

export async function splitKanjiSet(baseDir: string = process.cwd()): Promise<Record<KanjiLevel, KanjiEntry[]>> {
  const dataDir = path.join(baseDir, "data")
  const publicDir = path.join(baseDir, "public")
  const version = process.env.KANJISET_VERSION?.trim() || "v1"
  const inputFile = path.join(dataDir, `kanjiset-${version}.json`)

  console.log(`Reading ${path.basename(inputFile)}...`)
  const rawData = await fs.promises.readFile(inputFile, "utf8")
  const kanjiList = JSON.parse(rawData) as KanjiEntry[]

  console.log(`Total entries: ${kanjiList.length}`)

  const buckets: Record<KanjiLevel, KanjiEntry[]> = {
    n5: [],
    n4: [],
    n3: [],
    n2: [],
    n1: [],
  }

  for (const entry of kanjiList) {
    if (!entry.jlpt) continue
    const levelMatch = entry.jlpt.toLowerCase().match(/^jlpt-(n[1-5])$/)
    const level = levelMatch?.[1] as KanjiLevel | undefined
    if (level && buckets[level]) {
      buckets[level].push(entry)
    }
  }

  await fs.promises.mkdir(publicDir, { recursive: true })

  for (const level of KANJI_LEVELS) {
    const entries = buckets[level]
    if (!entries.length) {
      throw new Error(`Expected non-empty kanji bucket for level ${level}`)
    }

    const filename = `kanji-${level}.json`
    const filePath = path.join(publicDir, filename)

    await fs.promises.writeFile(filePath, JSON.stringify(entries), "utf8")
    console.log(`Created ${filename} with ${entries.length} entries`)
  }

  console.log("Splitting complete!")
  return buckets
}

if (import.meta.main) {
  splitKanjiSet().catch(err => {
    console.error("Failed to split kanjiset", err)
    process.exit(1)
  })
}
