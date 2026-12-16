/** Deterministic stratified mobile wordset builder within the mobile word cap. */
import type { JapaneseWord } from "@/types/japanese"
import type { WordSets } from "./contracts"
import { deriveBothForms } from "./compact"

export const MOBILE_WORDSET_CAP = 1500

type LengthBucket = "1-2" | "3-4" | "5-6" | "7+"

function getLengthBucket(kana: string): LengthBucket {
  const len = kana.length
  if (len <= 2) return "1-2"
  if (len <= 4) return "3-4"
  if (len <= 6) return "5-6"
  return "7+"
}

function selectStratified(words: JapaneseWord[], quota: number): JapaneseWord[] {
  if (quota <= 0) return []
  if (words.length <= quota) return [...words]

  // Build deterministic strata keyed by (groupId, lengthBucket).
  // Words with fewer distinct groups are prioritized first within each stratum
  // so narrow single-group custom filters on mobile still have matching words.
  const strataMap = new Map<string, number[]>()
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i]!
    const bucket = getLengthBucket(word.kana)
    const groups = word.groups.length > 0 ? word.groups : ["__none__"]
    for (let g = 0; g < groups.length; g += 1) {
      const key = `${groups[g]}:${bucket}`
      let list = strataMap.get(key)
      if (!list) {
        list = []
        strataMap.set(key, list)
      }
      list.push(i)
    }
  }

  const strataKeys = Array.from(strataMap.keys()).sort()
  const strata = strataKeys.map(key => {
    const indices = strataMap.get(key)!
    indices.sort((a, b) => {
      const ga = words[a]!.groups.length
      const gb = words[b]!.groups.length
      return ga !== gb ? ga - gb : a - b
    })
    return { indices, cursor: 0 }
  })

  const selected = new Set<number>()

  // Phase 1 & 2: Round-robin across all (groupId, lengthBucket) strata.
  // Round 0 guarantees coverage of every character group and length range;
  // subsequent rounds distribute remaining quota evenly across all strata.
  let progressed = true
  while (selected.size < quota && progressed) {
    progressed = false
    for (let s = 0; s < strata.length && selected.size < quota; s += 1) {
      const stratum = strata[s]!
      while (stratum.cursor < stratum.indices.length) {
        const idx = stratum.indices[stratum.cursor]!
        stratum.cursor += 1
        if (!selected.has(idx)) {
          selected.add(idx)
          progressed = true
          break
        }
      }
    }
  }

  // Fallback: if quota is still not reached, fill deterministically by index.
  if (selected.size < quota) {
    for (let i = 0; i < words.length && selected.size < quota; i += 1) {
      selected.add(i)
    }
  }

  // Preserve original source ordering.
  const ordered = Array.from(selected).sort((a, b) => a - b)
  return ordered.map(idx => words[idx]!)
}

export function buildMobileWordset(data: WordSets, cap: number = MOBILE_WORDSET_CAP): WordSets {
  const total = data.hiraganaWords.length + data.katakanaWords.length
  if (total <= cap) return data

  const hiraTotal = data.hiraganaWords.length
  const kataTotal = data.katakanaWords.length

  // Allocate budget proportionally while guaranteeing katakana isn't starved
  // when both scripts have substantial pools.
  let kataQuota = Math.round((cap * kataTotal) / total)
  const minKata = Math.min(kataTotal, Math.floor(cap * 0.3))
  const minHira = Math.min(hiraTotal, Math.floor(cap * 0.3))
  if (kataQuota < minKata) kataQuota = minKata
  if (cap - kataQuota < minHira) kataQuota = cap - minHira
  kataQuota = Math.min(kataTotal, Math.max(0, kataQuota))
  const hiraQuota = Math.min(hiraTotal, cap - kataQuota)

  const hiraganaWords = selectStratified(data.hiraganaWords, hiraQuota)
  const katakanaWords = selectStratified(data.katakanaWords, kataQuota)

  const result: WordSets = {
    version: data.version,
    hiraganaWords,
    katakanaWords,
  }
  if (data.bothForms !== undefined) {
    result.bothForms = deriveBothForms(hiraganaWords, katakanaWords)
  }
  return result
}
