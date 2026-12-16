/** Lossless compact wire encoding (v2 with v1 decode compatibility) for published static wordset assets. */
import type { JapaneseWord } from "@/types/japanese"
import type { KanaDictionary, KanaGroup } from "@/types/kana"
import kanaDictionaryData from "../shared/kanaDictionary.json"
import type { WordSets } from "./contracts"
import { WordsetError } from "./errors"

export const COMPACT_WORDSET_V1_FORMAT = "compact-v1" as const
export const COMPACT_WORDSET_V2_FORMAT = "compact-v2" as const
export const COMPACT_WORDSET_FORMAT = COMPACT_WORDSET_V2_FORMAT
export const EMPTY_ROMAJI_KANA_RE = /^[ゝゞゐゑヽヾヰヱー]$/

export type CompactV1WordTuple =
  | [string, string, number[]]
  | [string, string, number[], string | null]
  | [string, string, number[], string | null, string | null]
  | [string, string, number[], string | null, string | null, 0 | 1]

export interface CompactV1WordsetPayload {
  format: typeof COMPACT_WORDSET_V1_FORMAT
  version: number
  groupTable: string[]
  hiraganaWords: CompactV1WordTuple[]
  katakanaWords: CompactV1WordTuple[]
  bothForms?: CompactV1WordTuple[]
}

export type CompactV2WordTuple =
  | [string]
  | [string, string | null]
  | [string, string | null, string | null]
  | [string, string | null, string | null, string | null]
  | [string, string | null, string | null, string | null, 0 | 1 | null]
  | [string, string | null, string | null, string | null, 0 | 1 | null, string[], number?]

export interface CompactV2WordsetPayload {
  format: typeof COMPACT_WORDSET_V2_FORMAT
  version: number
  hiraganaWords: CompactV2WordTuple[]
  katakanaWords: CompactV2WordTuple[]
  deriveBothForms?: true
  bothForms?: CompactV2WordTuple[]
}

export type CompactWordTuple = CompactV2WordTuple
export type CompactWordsetPayload = CompactV2WordsetPayload

const KANA_START = 0x3040
const KANA_RANGE = 0xc0 // 0x3040..0x30ff

const groupIds: string[] = []
const singleGroupLo = new Uint32Array(KANA_RANGE)
const singleGroupHi = new Uint32Array(KANA_RANGE)
const isSecondKanaChar = new Uint8Array(KANA_RANGE)
const multiGroupMap = new Map<number, [number, number]>()
const kanaRomajiMap: Record<string, string> = {}

const dictionary = kanaDictionaryData as unknown as KanaDictionary
for (const groups of Object.values(dictionary) as Record<string, KanaGroup>[]) {
  for (const [groupId, group] of Object.entries(groups)) {
    const idx = groupIds.length
    groupIds.push(groupId)
    const loBit = idx < 32 ? (1 << idx) >>> 0 : 0
    const hiBit = idx >= 32 ? (1 << (idx - 32)) >>> 0 : 0
    for (const [ch, romajiList] of Object.entries(group.characters)) {
      if (!kanaRomajiMap[ch]) {
        kanaRomajiMap[ch] = Array.isArray(romajiList) && romajiList.length > 0 ? romajiList[0] ?? "" : ""
      }
      if (ch.length === 1) {
        const off = ch.charCodeAt(0) - KANA_START
        if (off >= 0 && off < KANA_RANGE) {
          singleGroupLo[off] = (singleGroupLo[off]! | loBit) >>> 0
          singleGroupHi[off] = (singleGroupHi[off]! | hiBit) >>> 0
        }
      } else if (ch.length === 2) {
        const c1 = ch.charCodeAt(0)
        const c2 = ch.charCodeAt(1)
        const off2 = c2 - KANA_START
        if (off2 >= 0 && off2 < KANA_RANGE) isSecondKanaChar[off2] = 1
        const key = (c1 << 16) | c2
        const prev = multiGroupMap.get(key)
        if (prev) {
          prev[0] = (prev[0] | loBit) >>> 0
          prev[1] = (prev[1] | hiBit) >>> 0
        } else {
          multiGroupMap.set(key, [loBit, hiBit])
        }
      }
    }
  }
}

const singleRomaji: string[] = new Array(KANA_RANGE).fill("")
const hasSingleRomaji = new Uint8Array(KANA_RANGE)
const multiRomaji = new Map<number, string>()
for (let off = 0; off < KANA_RANGE; off += 1) {
  const code = KANA_START + off
  const ch = String.fromCharCode(code)
  const kataCode = code >= 0x3041 && code <= 0x3096 ? code + 0x60 : code
  const romaji = kanaRomajiMap[ch] || kanaRomajiMap[String.fromCharCode(kataCode)] || ""
  singleRomaji[off] = romaji
  if (code !== 0x3063 && code !== 0x30c3 && code !== 0x30fc && romaji.trim()) {
    hasSingleRomaji[off] = 1
  }
}
for (const [kanaKey, romajiVal] of Object.entries(kanaRomajiMap)) {
  if (kanaKey.length === 2) {
    const c1 = kanaKey.charCodeAt(0)
    const c2 = kanaKey.charCodeAt(1)
    const off2 = c2 - KANA_START
    if (off2 >= 0 && off2 < KANA_RANGE) isSecondKanaChar[off2] = 1
    multiRomaji.set((c1 << 16) | c2, romajiVal)
  }
}

const validatedCompactWordLists = new WeakSet<JapaneseWord[]>()

export function isValidatedCompactWordList(words: JapaneseWord[]): boolean {
  return validatedCompactWordLists.has(words)
}

function hasDerivedRomaji(text: string): boolean {
  const len = text.length
  for (let i = 0; i < len; i += 1) {
    const c1 = text.charCodeAt(i)
    if (c1 === 0x3063 || c1 === 0x30c3 || c1 === 0x30fc) {
      continue
    }
    const off1 = c1 - KANA_START
    if (off1 >= 0 && off1 < KANA_RANGE) {
      if (hasSingleRomaji[off1]) return true
    } else {
      const mapped = kanaRomajiMap[text[i]!]
      if (mapped && mapped.trim()) return true
    }
    if (i + 1 < len) {
      const c2 = text.charCodeAt(i + 1)
      const off2 = c2 - KANA_START
      if (off2 >= 0 && off2 < KANA_RANGE && isSecondKanaChar[off2]) {
        const m = multiRomaji.get((c1 << 16) | c2)
        if (m && m.trim()) return true
      }
    }
  }
  return false
}

export function deriveWordGroups(kana: string): string[] {
  let lo = 0
  let hi = 0
  const len = kana.length
  for (let i = 0; i < len; i += 1) {
    const c1 = kana.charCodeAt(i)
    const off1 = c1 - KANA_START
    if (off1 >= 0 && off1 < KANA_RANGE) {
      lo |= singleGroupLo[off1]!
      hi |= singleGroupHi[off1]!
      if (i + 1 < len) {
        const c2 = kana.charCodeAt(i + 1)
        const off2 = c2 - KANA_START
        if (off2 >= 0 && off2 < KANA_RANGE && isSecondKanaChar[off2]) {
          const m = multiGroupMap.get((c1 << 16) | c2)
          if (m) {
            lo |= m[0]
            hi |= m[1]
          }
        }
      }
    }
  }
  const out: string[] = []
  while (lo !== 0) {
    const lsb = lo & -lo
    out.push(groupIds[31 - Math.clz32(lsb)]!)
    lo ^= lsb
  }
  while (hi !== 0) {
    const lsb = hi & -hi
    out.push(groupIds[32 + (31 - Math.clz32(lsb))]!)
    hi ^= lsb
  }
  return out
}

export function deriveWordRomaji(text: string): string {
  let romaji = ""
  let i = 0
  const len = text.length
  while (i < len) {
    const c1 = text.charCodeAt(i)
    if (c1 === 0x3063 || c1 === 0x30c3) {
      let nextMapped = ""
      if (i + 1 < len) {
        const n1 = text.charCodeAt(i + 1)
        if (i + 2 < len) {
          const n2 = text.charCodeAt(i + 2)
          const off2 = n2 - KANA_START
          if (off2 >= 0 && off2 < KANA_RANGE && isSecondKanaChar[off2]) {
            nextMapped = multiRomaji.get((n1 << 16) | n2) ?? ""
          }
        }
        if (!nextMapped) {
          const off1 = n1 - KANA_START
          if (off1 >= 0 && off1 < KANA_RANGE) nextMapped = singleRomaji[off1]!
          else nextMapped = kanaRomajiMap[text[i + 1]!] || ""
        }
      }
      if (nextMapped) {
        const fc = nextMapped.charCodeAt(0) | 32
        if (fc >= 98 && fc <= 122 && fc !== 101 && fc !== 105 && fc !== 111 && fc !== 117) {
          romaji += nextMapped[0]
        }
      }
      i += 1
      continue
    }
    if (c1 === 0x30fc) {
      const rlen = romaji.length
      if (rlen > 0) {
        const last = romaji.charCodeAt(rlen - 1)
        if (last === 97) romaji = romaji.slice(0, -1) + "ā"
        else if (last === 105) romaji = romaji.slice(0, -1) + "ī"
        else if (last === 117) romaji = romaji.slice(0, -1) + "ū"
        else if (last === 101) romaji = romaji.slice(0, -1) + "ē"
        else if (last === 111) romaji = romaji.slice(0, -1) + "ō"
      }
      i += 1
      continue
    }
    if (i + 1 < len) {
      const c2 = text.charCodeAt(i + 1)
      const off2 = c2 - KANA_START
      if (off2 >= 0 && off2 < KANA_RANGE && isSecondKanaChar[off2]) {
        const m = multiRomaji.get((c1 << 16) | c2)
        if (m) {
          romaji += m
          i += 2
          continue
        }
      }
    }
    const off1 = c1 - KANA_START
    if (off1 >= 0 && off1 < KANA_RANGE) romaji += singleRomaji[off1]!
    else romaji += kanaRomajiMap[text[i]!] || ""
    i += 1
  }

  let hasPair = false
  for (let j = 0; j + 1 < romaji.length; j += 1) {
    const a = romaji.charCodeAt(j)
    const b = romaji.charCodeAt(j + 1)
    if ((a === b && (a === 97 || a === 105 || a === 117 || a === 101 || a === 111)) || (a === 111 && b === 117)) {
      hasPair = true
      break
    }
  }
  if (!hasPair) return romaji
  return romaji
    .replace(/aa/g, "ā")
    .replace(/ii/g, "ī")
    .replace(/uu/g, "ū")
    .replace(/ee/g, "ē")
    .replace(/oo/g, "ō")
    .replace(/ou/g, "ō")
}

function kataToHira(text: string): string {
  let out = ""
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i)
    out += code >= 0x30a0 && code <= 0x30ff ? String.fromCharCode(code - 0x60) : text[i]
  }
  return out
}

export function deriveBothForms(hiraganaWords: JapaneseWord[], katakanaWords: JapaneseWord[]): JapaneseWord[] {
  const hiraSet = new Set<string>()
  for (let i = 0; i < hiraganaWords.length; i += 1) {
    hiraSet.add(hiraganaWords[i]!.kana)
  }
  const result: JapaneseWord[] = []
  for (let i = 0; i < katakanaWords.length; i += 1) {
    const word = katakanaWords[i]!
    if (hiraSet.has(kataToHira(word.kana))) {
      result.push(word)
    }
  }
  if (validatedCompactWordLists.has(katakanaWords)) {
    validatedCompactWordLists.add(result)
  }
  return result
}

const arraysEqual = (a: readonly string[], b: readonly string[]): boolean => {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false
  }
  return true
}

const wordsEqual = (a: JapaneseWord, b: JapaneseWord): boolean =>
  a.kana === b.kana &&
  a.romaji === b.romaji &&
  a.type === b.type &&
  a.meaning === b.meaning &&
  a.kanji === b.kanji &&
  a.length === b.length &&
  arraysEqual(a.groups, b.groups)

const wordListsEqual = (a: JapaneseWord[], b: JapaneseWord[]): boolean => {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i += 1) {
    if (!wordsEqual(a[i]!, b[i]!)) return false
  }
  return true
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

export const isCompactWordset = (value: unknown): boolean =>
  isRecord(value) && (value.format === COMPACT_WORDSET_V2_FORMAT || value.format === COMPACT_WORDSET_V1_FORMAT)

export function encodeCompactWordset(data: WordSets): CompactV2WordsetPayload {
  const encodeEntry = (word: JapaneseWord, defaultType: "hiragana" | "katakana"): CompactV2WordTuple => {
    const derivedRomaji = deriveWordRomaji(word.kana)
    const derivedGroups = deriveWordGroups(word.kana)
    const hasRomajiOverride = word.romaji !== derivedRomaji
    const hasTypeOverride = word.type !== defaultType
    const hasGroupsOverride = !arraysEqual(word.groups, derivedGroups)
    const hasKanji = word.kanji !== undefined
    const hasMeaning = word.meaning !== undefined

    if (word.length !== undefined) {
      return [word.kana, word.meaning ?? null, word.kanji ?? null, word.romaji, word.type === "katakana" ? 1 : 0, word.groups, word.length]
    }
    if (hasGroupsOverride) {
      return [
        word.kana,
        word.meaning ?? null,
        word.kanji ?? null,
        hasRomajiOverride ? word.romaji : null,
        hasTypeOverride ? (word.type === "katakana" ? 1 : 0) : null,
        word.groups,
      ]
    }
    if (hasTypeOverride) {
      return [
        word.kana,
        word.meaning ?? null,
        word.kanji ?? null,
        hasRomajiOverride ? word.romaji : null,
        word.type === "katakana" ? 1 : 0,
      ]
    }
    if (hasRomajiOverride) {
      return [word.kana, word.meaning ?? null, word.kanji ?? null, word.romaji]
    }
    if (hasKanji) {
      return [word.kana, word.meaning ?? null, word.kanji ?? null]
    }
    if (hasMeaning) {
      return [word.kana, word.meaning ?? null]
    }
    return [word.kana]
  }

  const payload: CompactV2WordsetPayload = {
    format: COMPACT_WORDSET_V2_FORMAT,
    version: data.version,
    hiraganaWords: data.hiraganaWords.map(word => encodeEntry(word, "hiragana")),
    katakanaWords: data.katakanaWords.map(word => encodeEntry(word, "katakana")),
  }

  if (data.bothForms !== undefined) {
    const derived = deriveBothForms(data.hiraganaWords, data.katakanaWords)
    if (wordListsEqual(data.bothForms, derived)) {
      payload.deriveBothForms = true
    } else {
      payload.bothForms = data.bothForms.map(word => encodeEntry(word, "katakana"))
    }
  }

  return payload
}

function decodeV1WordList(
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

function decodeV2WordList(
  rawList: unknown,
  defaultType: "hiragana" | "katakana",
): JapaneseWord[] {
  if (!Array.isArray(rawList)) throw new WordsetError("validation")

  const words: JapaneseWord[] = new Array(rawList.length)
  for (let i = 0; i < rawList.length; i += 1) {
    const tuple = rawList[i]
    if (!Array.isArray(tuple) || tuple.length < 1 || tuple.length > 7) {
      throw new WordsetError("validation")
    }

    const [kana, meaning, kanji, romajiOverride, typeFlag, groupsOverride] = tuple
    if (typeof kana !== "string" || !kana.trim()) {
      throw new WordsetError("validation")
    }
    if (meaning !== undefined && meaning !== null && typeof meaning !== "string") {
      throw new WordsetError("validation")
    }
    if (kanji !== undefined && kanji !== null && typeof kanji !== "string") {
      throw new WordsetError("validation")
    }
    if (romajiOverride !== undefined && romajiOverride !== null && typeof romajiOverride !== "string") {
      throw new WordsetError("validation")
    }

    let type: "hiragana" | "katakana" = defaultType
    if (typeFlag !== undefined && typeFlag !== null) {
      if (typeFlag !== 0 && typeFlag !== 1) throw new WordsetError("validation")
      type = typeFlag === 1 ? "katakana" : "hiragana"
    }

    let explicitGroups: string[] | undefined
    if (groupsOverride !== undefined) {
      if (!Array.isArray(groupsOverride)) {
        throw new WordsetError("validation")
      }
      for (let g = 0; g < groupsOverride.length; g += 1) {
        if (typeof groupsOverride[g] !== "string") {
          throw new WordsetError("validation")
        }
      }
      explicitGroups = groupsOverride as string[]
    }

    let explicitRomaji: string | undefined
    if (typeof romajiOverride === "string") {
      if (
        !romajiOverride.trim() &&
        !(
          romajiOverride === "" &&
          EMPTY_ROMAJI_KANA_RE.test(kana) &&
          (explicitGroups !== undefined ? explicitGroups.length === 0 : deriveWordGroups(kana).length === 0)
        )
      ) {
        throw new WordsetError("validation")
      }
      explicitRomaji = romajiOverride
    } else if (!hasDerivedRomaji(kana)) {
      const derivedGroups = explicitGroups ?? deriveWordGroups(kana)
      if (!(EMPTY_ROMAJI_KANA_RE.test(kana) && derivedGroups.length === 0)) {
        throw new WordsetError("validation")
      }
      explicitRomaji = ""
      explicitGroups = derivedGroups
    }

    let word: JapaneseWord
    if (explicitRomaji === undefined && explicitGroups === undefined) {
      word = {
        kana,
        get romaji() {
          const value = deriveWordRomaji(kana)
          Object.defineProperty(this, "romaji", {
            value,
            enumerable: true,
            writable: true,
            configurable: true,
          })
          return value
        },
        type,
        get groups() {
          const value = deriveWordGroups(kana)
          Object.defineProperty(this, "groups", {
            value,
            enumerable: true,
            writable: true,
            configurable: true,
          })
          return value
        },
      }
    } else if (explicitRomaji !== undefined && explicitGroups === undefined) {
      word = {
        kana,
        romaji: explicitRomaji,
        type,
        get groups() {
          const value = deriveWordGroups(kana)
          Object.defineProperty(this, "groups", {
            value,
            enumerable: true,
            writable: true,
            configurable: true,
          })
          return value
        },
      }
    } else if (explicitRomaji === undefined && explicitGroups !== undefined) {
      word = {
        kana,
        get romaji() {
          const value = deriveWordRomaji(kana)
          Object.defineProperty(this, "romaji", {
            value,
            enumerable: true,
            writable: true,
            configurable: true,
          })
          return value
        },
        type,
        groups: explicitGroups,
      }
    } else {
      word = { kana, romaji: explicitRomaji!, type, groups: explicitGroups! }
    }

    if (tuple.length === 7) {
      if (!Number.isSafeInteger(tuple[6]) || tuple[6] < 0) throw new WordsetError("validation")
      word.length = tuple[6]
    }
    if (typeof meaning === "string") word.meaning = meaning
    if (typeof kanji === "string") word.kanji = kanji
    words[i] = word
  }

  validatedCompactWordLists.add(words)
  return words
}

export function decodeCompactWordset(value: unknown): WordSets {
  if (!isRecord(value)) {
    throw new WordsetError("validation")
  }
  if (!Number.isSafeInteger(value.version) || Number(value.version) <= 0) {
    throw new WordsetError("validation")
  }
  if (value.format === COMPACT_WORDSET_V1_FORMAT) {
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
      hiraganaWords: decodeV1WordList(value.hiraganaWords, groupTable, "hiragana"),
      katakanaWords: decodeV1WordList(value.katakanaWords, groupTable, "katakana"),
    }
    if (value.bothForms !== undefined) {
      decoded.bothForms = decodeV1WordList(value.bothForms, groupTable, "katakana")
    }
    return decoded
  }

  if (value.format === COMPACT_WORDSET_V2_FORMAT) {
    if (value.groupTable !== undefined) {
      throw new WordsetError("validation")
    }
    if (value.deriveBothForms !== undefined && value.deriveBothForms !== true) {
      throw new WordsetError("validation")
    }
    const hiraganaWords = decodeV2WordList(value.hiraganaWords, "hiragana")
    const katakanaWords = decodeV2WordList(value.katakanaWords, "katakana")
    const decoded: WordSets = {
      version: value.version as number,
      hiraganaWords,
      katakanaWords,
    }
    if (value.bothForms !== undefined) {
      decoded.bothForms = decodeV2WordList(value.bothForms, "katakana")
    } else if (value.deriveBothForms === true) {
      Object.defineProperty(decoded, "bothForms", {
        enumerable: true,
        configurable: true,
        get() {
          const derived = deriveBothForms(hiraganaWords, katakanaWords)
          Object.defineProperty(this, "bothForms", {
            value: derived,
            enumerable: true,
            writable: true,
            configurable: true,
          })
          return derived
        },
      })
    }
    return decoded
  }

  throw new WordsetError("validation")
}
