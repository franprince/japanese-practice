import { readFileSync } from "node:fs"
import path from "node:path"
import { KanjiPracticeClient } from "@/components/kanji/kanji-practice-client"
import type { InitialKanjiEasyData } from "@/hooks/use-kanji-game"
import { createSeededRandom } from "@/lib/core/random"
import { getRandomKanji, getRandomOptions, type KanjiEntry } from "@/lib/japanese/kanji"

const INITIAL_KANJI_SEED = 0x2c4e6a81

function loadInitialKanjiEasyData(): InitialKanjiEasyData | undefined {
  const filePath = path.join(process.cwd(), "public", "kanji-n5.json")
  const raw = readFileSync(filePath, "utf8")
  const parsed = JSON.parse(raw) as KanjiEntry[]
  const entries = parsed.filter(entry => Boolean(entry.reading))
  if (!entries.length) return undefined

  const random = createSeededRandom(INITIAL_KANJI_SEED)
  const currentKanji = getRandomKanji(entries, undefined, random)
  const options = getRandomOptions(entries, currentKanji, 3, random)
  return { entries, question: { currentKanji, options } }
}

const initialEasyData = loadInitialKanjiEasyData()

export default function Page() {
  return <KanjiPracticeClient initialEasyData={initialEasyData} />
}
