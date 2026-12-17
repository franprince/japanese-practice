/** Own vocabulary acquisition and bounded LRU filtered cache with update invalidation. */
import { loadWordSets, normalizeLang, isMobileDevice, subscribeWordsetUpdates } from "../wordsets"
import type { DatasetLanguage, WordSets } from "../wordsets"
import {
  buildFilterKey,
  clampWordsetForMobile,
  filterWordPools,
  isMeaningBlacklisted,
  selectWordPools,
} from "./filtering"
import type { GameMode } from "@/types/game"
import type { JapaneseWord, WordFilter } from "@/types/japanese"

export const FILTERED_WORD_CACHE_MAX = 24

type WordValidationMap = WeakMap<JapaneseWord, boolean>

type CachedWordPool = {
  lang: DatasetLanguage
  words: JapaneseWord[]
  validationMap: WordValidationMap
}

const filteredWordCache = new Map<string, CachedWordPool>()
const wordValidationCache = new WeakMap<WordSets, WordValidationMap>()

function getCachedEntry(cacheKey: string): CachedWordPool | undefined {
  const entry = filteredWordCache.get(cacheKey)
  if (entry === undefined) return undefined
  filteredWordCache.delete(cacheKey)
  filteredWordCache.set(cacheKey, entry)
  return entry
}

function setCachedEntry(
  cacheKey: string,
  lang: DatasetLanguage,
  words: JapaneseWord[],
  validationMap: WordValidationMap,
): void {
  if (filteredWordCache.has(cacheKey)) {
    filteredWordCache.delete(cacheKey)
  } else if (filteredWordCache.size >= FILTERED_WORD_CACHE_MAX) {
    const oldestKey = filteredWordCache.keys().next().value
    if (oldestKey !== undefined) {
      filteredWordCache.delete(oldestKey)
    }
  }
  filteredWordCache.set(cacheKey, { lang, words, validationMap })
}

function getValidationMap(wordSets: WordSets): WordValidationMap {
  let validationMap = wordValidationCache.get(wordSets)
  if (!validationMap) {
    validationMap = new WeakMap<JapaneseWord, boolean>()
    wordValidationCache.set(wordSets, validationMap)
  }
  return validationMap
}

function isWordPlayable(validationMap: WordValidationMap, word: JapaneseWord): boolean {
  const cached = validationMap.get(word)
  if (cached !== undefined) return cached
  const playable = word.romaji.trim().length > 0 && !isMeaningBlacklisted(word.meaning)
  validationMap.set(word, playable)
  return playable
}

function drawValidWord(words: JapaneseWord[], validationMap: WordValidationMap): JapaneseWord | null {
  while (words.length > 0) {
    const index = Math.floor(Math.random() * words.length)
    const candidate = words[index]
    if (candidate && isWordPlayable(validationMap, candidate)) {
      return candidate
    }
    const last = words.pop()
    if (index < words.length && last !== undefined) {
      words[index] = last
    }
  }
  return null
}

export function handleWordsetUpdate(event: import("../wordsets").WordsetEvent) {
  if (event.type !== "updated" && event.type !== "tier-upgraded") return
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
  let wordSets
  try {
    wordSets = await loadWordSets(lang)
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
  const cached = getCachedEntry(cacheKey)

  if (cached) {
    return drawValidWord(cached.words, cached.validationMap)
  }

  const pools = selectWordPools(wordSets, type)
  const filtered = filterWordPools(pools, filter, { skipBlacklist: true })
  const clamped = clampWordsetForMobile(filtered, mobile)
  const validationMap = getValidationMap(wordSets)

  let choice = drawValidWord(clamped, validationMap)
  let poolToCache = clamped
  if (choice === null && clamped !== filtered) {
    // A wholly invalid sample must not leave the full corpus in the mobile cache.
    const playable = filtered.filter(word => isWordPlayable(validationMap, word))
    poolToCache = clampWordsetForMobile(playable, mobile)
    choice = drawValidWord(poolToCache, validationMap)
  }
  setCachedEntry(cacheKey, datasetLang, poolToCache, validationMap)
  return choice
}
