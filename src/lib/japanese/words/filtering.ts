/** Candidate composition, filtering and cache keys; never mutates source data. */
import { blacklist } from "../shared/blacklist"
import type { GameMode } from "@/types/game"
import type { CharacterGroup, JapaneseWord, WordFilter } from "@/types/japanese"
import type { WordSets } from "@/types/api"

const MOBILE_WORDSET_MAX = 1500
const NORMALIZED_BLACKLIST = blacklist
  .map(term => term.trim().toLowerCase())
  .filter(Boolean)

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
  const pool = [...words]
  for (let i = 0; i < MOBILE_WORDSET_MAX; i += 1) {
    const j = i + Math.floor(random() * (pool.length - i))
    const current = pool[i]!
    pool[i] = pool[j]!
    pool[j] = current
  }
  return pool.slice(0, MOBILE_WORDSET_MAX)
}

const isMeaningBlacklisted = (meaning?: string) => {
  if (!meaning) return false
  const lowerMeaning = meaning.toLowerCase()
  return NORMALIZED_BLACKLIST.some(term => lowerMeaning.includes(term))
}

export function selectWordPool(wordSets: WordSets, type: GameMode): JapaneseWord[] {
  const { hiraganaWords, katakanaWords, bothForms } = wordSets
  if (type === "hiragana") return hiraganaWords
  if (type === "katakana") return katakanaWords
  return [...hiraganaWords, ...katakanaWords, ...(bothForms ?? [])]
}

export function filterWordPool(words: JapaneseWord[], filter?: WordFilter): JapaneseWord[] {
  if (filter && filter.selectedGroups.length === 0) return []
  const selectedGroupSet = filter ? new Set(filter.selectedGroups) : null

  return words.filter(word => {
    if (filter && (word.kana.length < filter.minLength || word.kana.length > filter.maxLength)) {
      return false
    }
    if (selectedGroupSet && !word.groups.every(group => selectedGroupSet.has(group))) {
      return false
    }
    return !isMeaningBlacklisted(word.meaning)
  })
}
