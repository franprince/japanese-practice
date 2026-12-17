import { readFileSync } from "node:fs"
import path from "node:path"
import { WordsPracticeClient } from "@/components/words/words-practice-client"
import type { InitialWordQuestion } from "@/hooks/use-word-game"
import { createSeededRandom } from "@/lib/core/random"
import { buildCharacterGroups, buildKanaRomajiMap } from "@/lib/japanese/shared"
import { generateCharacters, resolvePracticeFilter, type CharacterGroup, type WordFilter } from "@/lib/japanese/words"
import { practiceDefaults } from "@/lib/practice-preferences"
import type { KanaDictionary } from "@/types/kana"

const INITIAL_WORDS_SEED = 0x3b5d7f91

function loadInitialWordsData(): {
  initialCharacterGroups: CharacterGroup[]
  initialQuestion?: InitialWordQuestion
} {
  const filePath = path.join(process.cwd(), "src", "lib", "japanese", "shared", "kanaDictionary.json")
  const dictionary = JSON.parse(readFileSync(filePath, "utf8")) as KanaDictionary
  const initialCharacterGroups = buildCharacterGroups(dictionary)
  const kanaRomajiMap = buildKanaRomajiMap(dictionary)

  const defaultFilter: WordFilter = {
    selectedGroups: initialCharacterGroups.map(group => group.id),
    minLength: 3,
    maxLength: 6,
  }
  const practiceFilter = resolvePracticeFilter(practiceDefaults.words.mode, defaultFilter, initialCharacterGroups)
  const word = generateCharacters(
    practiceDefaults.words.mode,
    practiceFilter,
    initialCharacterGroups,
    kanaRomajiMap,
    createSeededRandom(INITIAL_WORDS_SEED),
  )

  return {
    initialCharacterGroups,
    initialQuestion: word ? {
      mode: practiceDefaults.words.mode,
      gameType: "characters",
      filter: practiceFilter,
      question: { word, options: null },
    } : undefined,
  }
}

const initialWordsData = loadInitialWordsData()

export default function WordsPage() {
  return (
    <WordsPracticeClient
      initialCharacterGroups={initialWordsData.initialCharacterGroups}
      initialQuestion={initialWordsData.initialQuestion}
    />
  )
}
