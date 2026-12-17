import { readFileSync } from "node:fs"
import path from "node:path"
import { WordsPracticeClient } from "@/components/words/words-practice-client"
import { buildCharacterGroups } from "@/lib/japanese/shared"
import type { CharacterGroup } from "@/lib/japanese/words"
import type { KanaDictionary } from "@/types/kana"

function loadInitialCharacterGroups(): CharacterGroup[] {
  const filePath = path.join(process.cwd(), "src", "lib", "japanese", "shared", "kanaDictionary.json")
  const dictionary = JSON.parse(readFileSync(filePath, "utf8")) as KanaDictionary
  return buildCharacterGroups(dictionary)
}

const initialCharacterGroups = loadInitialCharacterGroups()

export default function WordsPage() {
  return <WordsPracticeClient initialCharacterGroups={initialCharacterGroups} />
}
