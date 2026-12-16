/** Candidate composition, filtering and cache keys; never mutates source data. */
import { blacklist } from "../shared/blacklist"
import { EMPTY_ROMAJI_KANA_RE, isValidatedCompactWordList } from "../wordsets"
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
  const skipEagerRomaji = isValidatedCompactWordList(words)
  let clean: JapaneseWord[] | null = null
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i]!
    const hasEmptyRomaji = skipEagerRomaji
      ? word.kana.length === 1 && EMPTY_ROMAJI_KANA_RE.test(word.kana) && !word.romaji.trim()
      : !word.romaji.trim()
    if (hasEmptyRomaji || isMeaningBlacklisted(word.meaning)) {
      if (!clean) clean = words.slice(0, i)
    } else if (clean) {
      clean.push(word)
    }
  }
  return clean ?? words
}

export function sanitizeWordSets(wordSets: WordSets): SanitizedWordSets {
  const result: SanitizedWordSets = {
    hiraganaWords: sanitizeWordArray(wordSets.hiraganaWords),
    katakanaWords: sanitizeWordArray(wordSets.katakanaWords),
  }
  const bothFormsDesc = Object.getOwnPropertyDescriptor(wordSets, "bothForms")
  if (bothFormsDesc && typeof bothFormsDesc.get === "function") {
    Object.defineProperty(result, "bothForms", {
      enumerable: true,
      configurable: true,
      get() {
        const raw = wordSets.bothForms
        const sanitized = raw ? sanitizeWordArray(raw) : undefined
        Object.defineProperty(this, "bothForms", {
          value: sanitized,
          enumerable: true,
          writable: true,
          configurable: true,
        })
        return sanitized
      },
    })
  } else {
    result.bothForms = wordSets.bothForms ? sanitizeWordArray(wordSets.bothForms) : undefined
  }
  return result
}

export function selectWordPools(wordSets: SanitizedWordSets, type: GameMode): JapaneseWord[][] {
  if (type === "hiragana") return [wordSets.hiraganaWords]
  if (type === "katakana") return [wordSets.katakanaWords]
  const { hiraganaWords, katakanaWords, bothForms } = wordSets
  return bothForms ? [hiraganaWords, katakanaWords, bothForms] : [hiraganaWords, katakanaWords]
}

export function selectWordPool(wordSets: WordSets, type: GameMode): JapaneseWord[] {
  if (type === "hiragana") return wordSets.hiraganaWords
  if (type === "katakana") return wordSets.katakanaWords
  const { hiraganaWords, katakanaWords, bothForms } = wordSets
  return [...hiraganaWords, ...katakanaWords, ...(bothForms ?? [])]
}

export function filterWordPools(
  pools: readonly (readonly JapaneseWord[])[],
  filter?: WordFilter,
  options?: { skipBlacklist?: boolean },
): JapaneseWord[] {
  if (filter && filter.selectedGroups.length === 0) return []
  const selectedGroupSet = filter ? new Set(filter.selectedGroups) : null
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
      if (selectedGroupSet) {
        let allGroupsMatch = true
        const groups = word.groups
        for (let g = 0; g < groups.length; g += 1) {
          if (!selectedGroupSet.has(groups[g]!)) {
            allGroupsMatch = false
            break
          }
        }
        if (!allGroupsMatch) continue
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
