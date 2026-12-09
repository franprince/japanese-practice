/** Own vocabulary acquisition and the existing process-lifetime filtered cache. */
import { loadWordSets, normalizeLang, isMobileDevice } from "../wordsets"
import { getCharacterGroups } from "../shared/kana-dictionary-loader"
import { kanaToRomaji } from "./romaji"
import { buildFilterKey, clampWordsetForMobile, filterWordPool, selectWordPool } from "./filtering"
import type { GameMode } from "@/types/game"
import type { JapaneseWord, WordFilter } from "@/types/japanese"

const filteredWordCache = new Map<string, JapaneseWord[]>()
const hasHiragana = (text: string) => /[\u3040-\u309F]/.test(text)
const hasKatakana = (text: string) => /[\u30A0-\u30FF]/.test(text)

interface CodedError extends Error {
  code?: string
}

export async function getRandomWord(
  type: GameMode,
  filter?: WordFilter,
  lang?: "en" | "es" | "ja",
): Promise<JapaneseWord | null> {

  const loadedCharacterGroups = await getCharacterGroups()

  let wordSets
  try {
    wordSets = await loadWordSets({
      characterGroups: loadedCharacterGroups,
      kanaToRomaji,
      hasHiragana,
      hasKatakana,
    }, lang)
  } catch (err: unknown) {
    if (err instanceof Error) {
      const coded = err as CodedError
      if (coded.code === "MOBILE_AUTH_REQUIRED" || coded.message.includes("Wordset fetch blocked")) {
        if (!coded.code) coded.code = "MOBILE_AUTH_REQUIRED"
        throw coded
      }
    }
    throw err
  }

  const datasetLang = normalizeLang(lang)
  const mobile = isMobileDevice()
  const cacheKey = buildFilterKey(type, filter, datasetLang, mobile)
  let words = filteredWordCache.get(cacheKey)

  if (!words) {
    const pool = selectWordPool(wordSets, type)
    words = clampWordsetForMobile(filterWordPool(pool, filter), mobile)
    filteredWordCache.set(cacheKey, words)
  }

  if (words.length === 0) return null
  const choice = words[Math.floor(Math.random() * words.length)]
  return choice ?? null
}
