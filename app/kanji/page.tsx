import { readFileSync } from "node:fs"
import path from "node:path"
import { KanjiPracticeClient } from "@/components/kanji/kanji-practice-client"
import type { InitialKanjiEasyData } from "@/hooks/use-kanji-game"
import type { KanjiEntry } from "@/lib/japanese/kanji"

function loadInitialKanjiEasyData(): InitialKanjiEasyData | undefined {
  const filePath = path.join(process.cwd(), "public", "kanji-n5.json")
  const raw = readFileSync(filePath, "utf8")
  const parsed = JSON.parse(raw) as KanjiEntry[]
  const entries = parsed.filter(entry => Boolean(entry.reading))
  if (!entries.length) return undefined

  return { entries }
}

const initialEasyData = loadInitialKanjiEasyData()

export default function Page() {
  return <KanjiPracticeClient initialEasyData={initialEasyData} />
}
