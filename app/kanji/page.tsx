import { readFileSync } from "node:fs"
import path from "node:path"
import { KanjiPracticeClient } from "@/components/kanji/kanji-practice-client"
import type { InitialKanjiQuestion } from "@/hooks/use-kanji-game"
import { createSeededRandom } from "@/lib/core/random"
import { getRandomKanji, getRandomOptions, type KanjiEntry } from "@/lib/japanese/kanji"

const INITIAL_KANJI_SEED = 0x2c4e6a81
const FIRST_QUESTION_CANDIDATES = 16

function toKanjiEntry(entry: KanjiEntry): KanjiEntry {
  return {
    char: entry.char,
    reading: entry.reading,
    meaning_en: entry.meaning_en,
    meaning_es: entry.meaning_es,
    jlpt: entry.jlpt,
  }
}

function loadInitialKanjiQuestion(): InitialKanjiQuestion | undefined {
  const filePath = path.join(process.cwd(), "public", "kanji-n5.json")
  const raw = readFileSync(filePath, "utf8")
  const parsed = JSON.parse(raw) as KanjiEntry[]
  const entries = parsed.filter(entry => Boolean(entry.reading))
  if (!entries.length) return undefined

  const random = createSeededRandom(INITIAL_KANJI_SEED)
  const currentKanji = getRandomKanji(entries, undefined, random)
  const options = getRandomOptions(entries, currentKanji, 3, random)
  const shuffled = [...entries]
  for (let index = shuffled.length - 1; index > 0; index--) {
    const swap = Math.floor(random() * (index + 1))
    ;[shuffled[index], shuffled[swap]] = [shuffled[swap]!, shuffled[index]!]
  }
  return {
    currentKanji: toKanjiEntry(currentKanji),
    options: options.map(toKanjiEntry),
    candidates: shuffled.slice(0, FIRST_QUESTION_CANDIDATES).map(toKanjiEntry),
  }
}

const initialEasyQuestion = loadInitialKanjiQuestion()

export default function Page() {
  return <KanjiPracticeClient initialEasyQuestion={initialEasyQuestion} />
}
