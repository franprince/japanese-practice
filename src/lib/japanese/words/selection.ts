/** Own vocabulary acquisition and bounded LRU filtered cache with update invalidation. */
import {
  createWordGroupMatcher,
  loadWordSets,
  normalizeLang,
  isMobileDevice,
  subscribeWordsetUpdates,
} from "../wordsets"
import type { DatasetLanguage, WordGroupMatcher, WordSets } from "../wordsets"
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
const REJECTION_SAMPLE_ATTEMPTS = 128

type WordValidationMap = WeakMap<JapaneseWord, boolean>

type CachedWordPool =
  | {
      kind: "filtered"
      lang: DatasetLanguage
      words: JapaneseWord[]
      validationMap: WordValidationMap
    }
  | {
      kind: "lazy"
      lang: DatasetLanguage
      pools: JapaneseWord[][]
      totalLength: number
      filter?: WordFilter
      matchesGroups: WordGroupMatcher | null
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

function setCachedEntry(cacheKey: string, entry: CachedWordPool): void {
  if (filteredWordCache.has(cacheKey)) {
    filteredWordCache.delete(cacheKey)
  } else if (filteredWordCache.size >= FILTERED_WORD_CACHE_MAX) {
    const oldestKey = filteredWordCache.keys().next().value
    if (oldestKey !== undefined) {
      filteredWordCache.delete(oldestKey)
    }
  }
  filteredWordCache.set(cacheKey, entry)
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

function pickFromPools(pools: readonly (readonly JapaneseWord[])[], index: number): JapaneseWord | undefined {
  let offset = index
  for (let p = 0; p < pools.length; p += 1) {
    const pool = pools[p]!
    if (offset < pool.length) return pool[offset]
    offset -= pool.length
  }
  return undefined
}

function sampleValidWord(
  pools: readonly (readonly JapaneseWord[])[],
  totalLength: number,
  filter: WordFilter | undefined,
  matchesGroups: WordGroupMatcher | null,
  validationMap: WordValidationMap,
): JapaneseWord | null {
  if (totalLength === 0) return null
  const minLength = filter?.minLength
  const maxLength = filter?.maxLength

  for (let attempt = 0; attempt < REJECTION_SAMPLE_ATTEMPTS; attempt += 1) {
    const index = Math.floor(Math.random() * totalLength)
    const candidate = pickFromPools(pools, index)
    if (!candidate) continue
    if (filter && (candidate.kana.length < minLength! || candidate.kana.length > maxLength!)) {
      continue
    }
    if (matchesGroups && !matchesGroups(candidate)) {
      continue
    }
    if (isWordPlayable(validationMap, candidate)) {
      return candidate
    }
  }
  return null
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
    if (cached.kind === "filtered") {
      return drawValidWord(cached.words, cached.validationMap)
    }
    const sampled = sampleValidWord(
      cached.pools,
      cached.totalLength,
      cached.filter,
      cached.matchesGroups,
      cached.validationMap,
    )
    if (sampled !== null) return sampled
    const filtered = filterWordPools(cached.pools, cached.filter, {
      skipBlacklist: true,
      matchesGroups: cached.matchesGroups,
    })
    const choice = drawValidWord(filtered, cached.validationMap)
    setCachedEntry(cacheKey, {
      kind: "filtered",
      lang: cached.lang,
      words: filtered,
      validationMap: cached.validationMap,
    })
    return choice
  }

  const validationMap = getValidationMap(wordSets)
  if (filter && (filter.selectedGroups.length === 0 || filter.minLength > filter.maxLength)) {
    setCachedEntry(cacheKey, {
      kind: "filtered",
      lang: datasetLang,
      words: [],
      validationMap,
    })
    return null
  }

  const pools = selectWordPools(wordSets, type)
  let totalLength = 0
  for (let p = 0; p < pools.length; p += 1) {
    totalLength += pools[p]!.length
  }

  const matchesGroups = filter ? createWordGroupMatcher(filter.selectedGroups) : null

  if (!mobile && totalLength > 0) {
    const sampled = sampleValidWord(pools, totalLength, filter, matchesGroups, validationMap)
    if (sampled !== null) {
      setCachedEntry(cacheKey, {
        kind: "lazy",
        lang: datasetLang,
        pools,
        totalLength,
        filter: filter
          ? { selectedGroups: [...filter.selectedGroups], minLength: filter.minLength, maxLength: filter.maxLength }
          : undefined,
        matchesGroups,
        validationMap,
      })
      return sampled
    }
  }

  const filtered = filterWordPools(pools, filter, { skipBlacklist: true, matchesGroups })
  const clamped = clampWordsetForMobile(filtered, mobile)

  let choice = drawValidWord(clamped, validationMap)
  let poolToCache = clamped
  if (choice === null && clamped !== filtered) {
    // A wholly invalid sample must not leave the full corpus in the mobile cache.
    const playable = filtered.filter(word => isWordPlayable(validationMap, word))
    poolToCache = clampWordsetForMobile(playable, mobile)
    choice = drawValidWord(poolToCache, validationMap)
  }
  setCachedEntry(cacheKey, {
    kind: "filtered",
    lang: datasetLang,
    words: poolToCache,
    validationMap,
  })
  return choice
}
