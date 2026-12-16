/** Lossless compact wire encoding for published static wordset assets. */
import type { JapaneseWord } from "@/types/japanese"
import type { WordSets } from "./contracts"
import { WordsetError } from "./errors"

export const COMPACT_WORDSET_FORMAT = "compact-v1" as const
export const EMPTY_ROMAJI_KANA_RE = /^[ゝゞゐゑヽヾヰヱー]$/

export type CompactWordTuple =
  | [string, string, number[]]
  | [string, string, number[], string | null]
  | [string, string, number[], string | null, string | null]
  | [string, string, number[], string | null, string | null, 0 | 1]

export interface CompactWordsetPayload {
  format: typeof COMPACT_WORDSET_FORMAT
  version: number
  groupTable: string[]
  hiraganaWords: CompactWordTuple[]
  katakanaWords: CompactWordTuple[]
  bothForms?: CompactWordTuple[]
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

export const isCompactWordset = (value: unknown): boolean =>
  isRecord(value) && value.format === COMPACT_WORDSET_FORMAT

export function encodeCompactWordset(data: WordSets): CompactWordsetPayload {
  const groupTable: string[] = []
  const groupIndex = new Map<string, number>()

  const resolveGroupIndex = (group: string): number => {
    const existing = groupIndex.get(group)
    if (existing !== undefined) return existing
    const next = groupTable.length
    groupTable.push(group)
    groupIndex.set(group, next)
    return next
  }

  const encodeEntry = (word: JapaneseWord, defaultType: "hiragana" | "katakana"): CompactWordTuple => {
    const groups = word.groups.map(resolveGroupIndex)
    const hasTypeOverride = word.type !== defaultType
    const hasKanji = word.kanji !== undefined
    const hasMeaning = word.meaning !== undefined

    if (hasTypeOverride) {
      return [
        word.kana,
        word.romaji,
        groups,
        word.meaning ?? null,
        word.kanji ?? null,
        word.type === "katakana" ? 1 : 0,
      ]
    }
    if (hasKanji) {
      return [word.kana, word.romaji, groups, word.meaning ?? null, word.kanji ?? null]
    }
    if (hasMeaning) {
      return [word.kana, word.romaji, groups, word.meaning ?? null]
    }
    return [word.kana, word.romaji, groups]
  }

  const payload: CompactWordsetPayload = {
    format: COMPACT_WORDSET_FORMAT,
    version: data.version,
    groupTable,
    hiraganaWords: data.hiraganaWords.map(word => encodeEntry(word, "hiragana")),
    katakanaWords: data.katakanaWords.map(word => encodeEntry(word, "katakana")),
  }

  if (data.bothForms !== undefined) {
    payload.bothForms = data.bothForms.map(word => encodeEntry(word, "katakana"))
  }

  return payload
}

function decodeWordList(
  rawList: unknown,
  groupTable: string[],
  defaultType: "hiragana" | "katakana",
): JapaneseWord[] {
  if (!Array.isArray(rawList)) throw new WordsetError("validation")

  const words: JapaneseWord[] = new Array(rawList.length)
  for (let i = 0; i < rawList.length; i += 1) {
    const tuple = rawList[i]
    if (!Array.isArray(tuple) || tuple.length < 3 || tuple.length > 6) {
      throw new WordsetError("validation")
    }

    const [kana, romaji, groupIndexes, meaning, kanji, typeFlag] = tuple
    if (
      typeof kana !== "string" ||
      !kana.trim() ||
      typeof romaji !== "string" ||
      !Array.isArray(groupIndexes) ||
      (!romaji.trim() && !(romaji === "" && EMPTY_ROMAJI_KANA_RE.test(kana) && groupIndexes.length === 0))
    ) {
      throw new WordsetError("validation")
    }

    const groups: string[] = new Array(groupIndexes.length)
    for (let g = 0; g < groupIndexes.length; g += 1) {
      const idx = groupIndexes[g]
      if (!Number.isSafeInteger(idx) || idx < 0 || idx >= groupTable.length) {
        throw new WordsetError("validation")
      }
      groups[g] = groupTable[idx]!
    }

    if (meaning !== undefined && meaning !== null && typeof meaning !== "string") {
      throw new WordsetError("validation")
    }
    if (kanji !== undefined && kanji !== null && typeof kanji !== "string") {
      throw new WordsetError("validation")
    }

    let type: "hiragana" | "katakana" = defaultType
    if (typeFlag !== undefined) {
      if (typeFlag !== 0 && typeFlag !== 1) throw new WordsetError("validation")
      type = typeFlag === 1 ? "katakana" : "hiragana"
    }

    const word: JapaneseWord = { kana, romaji, type, groups }
    if (typeof meaning === "string") word.meaning = meaning
    if (typeof kanji === "string") word.kanji = kanji
    words[i] = word
  }

  return words
}

export function decodeCompactWordset(value: unknown): WordSets {
  if (!isRecord(value) || value.format !== COMPACT_WORDSET_FORMAT) {
    throw new WordsetError("validation")
  }
  if (!Number.isSafeInteger(value.version) || Number(value.version) <= 0) {
    throw new WordsetError("validation")
  }
  if (!Array.isArray(value.groupTable)) {
    throw new WordsetError("validation")
  }
  for (let i = 0; i < value.groupTable.length; i += 1) {
    if (typeof value.groupTable[i] !== "string") {
      throw new WordsetError("validation")
    }
  }

  const groupTable = value.groupTable as string[]
  const decoded: WordSets = {
    version: value.version as number,
    hiraganaWords: decodeWordList(value.hiraganaWords, groupTable, "hiragana"),
    katakanaWords: decodeWordList(value.katakanaWords, groupTable, "katakana"),
  }

  if (value.bothForms !== undefined) {
    decoded.bothForms = decodeWordList(value.bothForms, groupTable, "katakana")
  }

  return decoded
}
