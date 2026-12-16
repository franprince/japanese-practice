/** Own vocabulary acquisition and bounded LRU filtered cache with update invalidation. */
import { loadWordSets, normalizeLang, isMobileDevice, subscribeWordsetUpdates } from "../wordsets"
import type { DatasetLanguage, WordSets } from "../wordsets"
import { getCharacterGroups } from "../shared/kana-dictionary-loader"
import { kanaToRomaji } from "./romaji"
import {
  buildFilterKey,
  clampWordsetForMobile,
  filterWordPools,
  sanitizeWordSets,
  selectWordPools,
  type SanitizedWordSets,
} from "./filtering"
import type { GameMode } from "@/types/game"
import type { JapaneseWord, WordFilter } from "@/types/japanese"

export const FILTERED_WORD_CACHE_MAX = 24

type CachedWordPool = {
  lang: DatasetLanguage
  words: JapaneseWord[]
}

const filteredWordCache = new Map<string, CachedWordPool>()
const sanitizedWordSetsCache = new WeakMap<WordSets, SanitizedWordSets>()
const hasHiragana = (text: string) => /[\u3040-\u309F]/.test(text)
const hasKatakana = (text: string) => /[\u30A0-\u30FF]/.test(text)

function getCachedWords(cacheKey: string): JapaneseWord[] | undefined {
  const entry = filteredWordCache.get(cacheKey)
  if (entry === undefined) return undefined
  filteredWordCache.delete(cacheKey)
  filteredWordCache.set(cacheKey, entry)
  return entry.words
}

function setCachedWords(cacheKey: string, lang: DatasetLanguage, words: JapaneseWord[]): void {
  if (filteredWordCache.has(cacheKey)) {
    filteredWordCache.delete(cacheKey)
  } else if (filteredWordCache.size >= FILTERED_WORD_CACHE_MAX) {
    const oldestKey = filteredWordCache.keys().next().value
    if (oldestKey !== undefined) {
      filteredWordCache.delete(oldestKey)
    }
  }
  filteredWordCache.set(cacheKey, { lang, words })
}

function getSanitizedWordSets(wordSets: WordSets): SanitizedWordSets {
  let sanitized = sanitizedWordSetsCache.get(wordSets)
  if (!sanitized) {
    sanitized = sanitizeWordSets(wordSets)
    sanitizedWordSetsCache.set(wordSets, sanitized)
  }
  return sanitized
}

export function handleWordsetUpdate(event: import("../wordsets").WordsetEvent) {
  if (event.type !== "updated") return
  const targetLang = normalizeLang(event.lang)
  for (const [key, entry] of filteredWordCache) {
    if (entry.lang === targetLang) {
      filteredWordCache.delete(key)
    }
  }
}

subscribeWordsetUpdates(handleWordsetUpdate)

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
  let words = getCachedWords(cacheKey)

  if (!words) {
    const sanitized = getSanitizedWordSets(wordSets)
    const pools = selectWordPools(sanitized, type)
    words = clampWordsetForMobile(filterWordPools(pools, filter, { skipBlacklist: true }), mobile)
    setCachedWords(cacheKey, datasetLang, words)
  }

  if (words.length === 0) return null
  const choice = words[Math.floor(Math.random() * words.length)]
  return choice ?? null
}
