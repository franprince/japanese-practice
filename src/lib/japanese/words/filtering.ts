/** Candidate composition, filtering and cache keys; never mutates source data. */
import { blacklist } from "../shared/blacklist"
import { createWordGroupMatcher, hasLazyDerivedBothForms } from "../wordsets"
import type { WordGroupMatcher } from "../wordsets"
import type { GameMode } from "@/types/game"
import type { CharacterGroup, JapaneseWord, WordFilter } from "@/types/japanese"
import type { WordSets } from "@/types/api"

const MOBILE_WORDSET_MAX = 1500
const NORMALIZED_BLACKLIST = blacklist
  .map(term => term.trim().toLowerCase())
  .filter(Boolean)
const escapeRegExp = (term: string) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
const BLACKLIST_PATTERN = NORMALIZED_BLACKLIST.length > 0
  ? new RegExp(NORMALIZED_BLACKLIST.map(escapeRegExp).join("|"), "i")
  : null

export type SanitizedWordSets = Pick<WordSets, "hiraganaWords" | "katakanaWords" | "bothForms">

/** Advanced groups and length apply only while the Custom subject is active. */
export function resolvePracticeFilter(mode: GameMode, customFilter: WordFilter, groups: CharacterGroup[]): WordFilter {
  if (mode === "custom") return customFilter
  return {
    selectedGroups: groups.filter(group => mode === "both" || group.type === mode).map(group => group.id),
    minLength: 3,
    maxLength: 6,
  }
}

export const buildFilterKey = (type: GameMode, filter: WordFilter | undefined, lang: string, isMobile: boolean) => {
  if (!filter) return `${type}:${lang}:${isMobile ? "mobile" : "desktop"}:none`
  const sortedGroups = [...filter.selectedGroups].sort()
  return `${type}:${lang}:${isMobile ? "mobile" : "desktop"}:${filter.minLength}-${filter.maxLength}:${sortedGroups.join("|")}`
}

export const clampWordsetForMobile = (words: JapaneseWord[], mobile: boolean, random: () => number = Math.random) => {
  if (!mobile || words.length <= MOBILE_WORDSET_MAX) return words
  const sample: JapaneseWord[] = new Array(MOBILE_WORDSET_MAX)
  const swaps = new Map<number, number>()
  const length = words.length
  for (let i = 0; i < MOBILE_WORDSET_MAX; i += 1) {
    const j = i + Math.floor(random() * (length - i))
    const valueAtI = swaps.get(i) ?? i
    const valueAtJ = swaps.get(j) ?? j
    sample[i] = words[valueAtJ]!
    if (j !== i) {
      swaps.set(j, valueAtI)
    }
  }
  return sample
}

export const isMeaningBlacklisted = (meaning?: string) => {
  if (!meaning || !BLACKLIST_PATTERN) return false
  return BLACKLIST_PATTERN.test(meaning)
}

function sanitizeWordArray(words: JapaneseWord[]): JapaneseWord[] {
  let clean: JapaneseWord[] | null = null
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i]!
    if (!word.romaji.trim() || isMeaningBlacklisted(word.meaning)) {
      if (!clean) clean = words.slice(0, i)
    } else if (clean) {
      clean.push(word)
    }
  }
  return clean ?? words
}

export function sanitizeWordSets(wordSets: WordSets): SanitizedWordSets {
  return {
    hiraganaWords: sanitizeWordArray(wordSets.hiraganaWords),
    katakanaWords: sanitizeWordArray(wordSets.katakanaWords),
    bothForms: wordSets.bothForms ? sanitizeWordArray(wordSets.bothForms) : undefined,
  }
}

export function selectWordPools(wordSets: SanitizedWordSets, type: GameMode): JapaneseWord[][] {
  if (type === "hiragana") return [wordSets.hiraganaWords]
  if (type === "katakana") return [wordSets.katakanaWords]
  if (hasLazyDerivedBothForms(wordSets)) {
    return [wordSets.hiraganaWords, wordSets.katakanaWords]
  }
  return wordSets.bothForms
    ? [wordSets.hiraganaWords, wordSets.katakanaWords, wordSets.bothForms]
    : [wordSets.hiraganaWords, wordSets.katakanaWords]
}

export function selectWordPool(wordSets: WordSets, type: GameMode): JapaneseWord[] {
  const { hiraganaWords, katakanaWords, bothForms } = wordSets
  if (type === "hiragana") return hiraganaWords
  if (type === "katakana") return katakanaWords
  return [...hiraganaWords, ...katakanaWords, ...(bothForms ?? [])]
}

export function filterWordPools(
  pools: readonly (readonly JapaneseWord[])[],
  filter?: WordFilter,
  options?: { skipBlacklist?: boolean; matchesGroups?: WordGroupMatcher | null },
): JapaneseWord[] {
  if (filter && filter.selectedGroups.length === 0) return []
  const matchesGroups = options?.matchesGroups !== undefined
    ? options.matchesGroups
    : (filter ? createWordGroupMatcher(filter.selectedGroups) : null)
  const skipBlacklist = options?.skipBlacklist ?? false
  const minLength = filter?.minLength
  const maxLength = filter?.maxLength
  const filtered: JapaneseWord[] = []

  for (let p = 0; p < pools.length; p += 1) {
    const pool = pools[p]!
    for (let i = 0; i < pool.length; i += 1) {
      const word = pool[i]!
      if (filter && (word.kana.length < minLength! || word.kana.length > maxLength!)) {
        continue
      }
      if (matchesGroups && !matchesGroups(word)) {
        continue
      }
      if (!skipBlacklist && isMeaningBlacklisted(word.meaning)) {
        continue
      }
      filtered.push(word)
    }
  }

  return filtered
}

export function filterWordPool(words: JapaneseWord[], filter?: WordFilter): JapaneseWord[] {
  return filterWordPools([words], filter)
}
