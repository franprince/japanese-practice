/** Lossless compact wire encoding (v2 with v1 decode compatibility) for published static wordset assets. */
import type { JapaneseWord } from "@/types/japanese"
import type { KanaDictionary, KanaGroup } from "@/types/kana"
import kanaDictionaryData from "../shared/kanaDictionary.json"
import { buildKanaRomajiMap } from "../shared/kana-dictionary-loader"
import { buildKanaRomajiTables, convertKanaWithTables, hasRomajiWithTables } from "../shared/romaji"
import type { WordSets } from "./contracts"
import { WordsetError } from "./errors"

export const COMPACT_WORDSET_V1_FORMAT = "compact-v1" as const
export const COMPACT_WORDSET_V2_FORMAT = "compact-v2" as const
export const EMPTY_ROMAJI_KANA_RE = /^[ゝゞゐゑヽヾヰヱー]$/

type CompactV2WordTuple =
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

const KANA_START = 0x3040
const KANA_RANGE = 0xc0 // 0x3040..0x30ff

const groupIds: string[] = []
const groupIdToIndex = new Map<string, number>()
let allGroupsLo = 0
let allGroupsHi = 0
const singleGroupLo = new Uint32Array(KANA_RANGE)
const singleGroupHi = new Uint32Array(KANA_RANGE)
const isSecondKanaChar = new Uint8Array(KANA_RANGE)
const multiGroupMap = new Map<number, [number, number]>()

const dictionary = kanaDictionaryData as unknown as KanaDictionary
for (const groups of Object.values(dictionary) as Record<string, KanaGroup>[]) {
  for (const [groupId, group] of Object.entries(groups)) {
    const idx = groupIds.length
    groupIds.push(groupId)
    groupIdToIndex.set(groupId, idx)
    const loBit = idx < 32 ? (1 << idx) >>> 0 : 0
    const hiBit = idx >= 32 ? (1 << (idx - 32)) >>> 0 : 0
    allGroupsLo = (allGroupsLo | loBit) >>> 0
    allGroupsHi = (allGroupsHi | hiBit) >>> 0
    for (const ch of Object.keys(group.characters)) {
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

const romajiTables = buildKanaRomajiTables(buildKanaRomajiMap(dictionary))

function hasDerivedRomaji(text: string): boolean {
  return hasRomajiWithTables(text, romajiTables)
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
  return convertKanaWithTables(text, romajiTables)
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

// Share descriptors across the corpus so unaccessed entries do not allocate closures.
function lazyField<T>(key: string, derive: (kana: string) => T): PropertyDescriptor {
  return {
    configurable: true,
    enumerable: true,
    get(this: JapaneseWord) {
      const value = derive(this.kana)
      Object.defineProperty(this, key, { value, writable: true, enumerable: true, configurable: true })
      return value
    },
    set(this: JapaneseWord, value: T) {
      Object.defineProperty(this, key, { value, writable: true, enumerable: true, configurable: true })
    },
  }
}

const lazyRomaji = lazyField("romaji", deriveWordRomaji)
const lazyGroups = lazyField("groups", deriveWordGroups)

export const compactWordPrototype = Object.defineProperties(
  {},
  {
    romaji: lazyRomaji,
    groups: lazyGroups,
  },
)

export type WordGroupMatcher = (word: JapaneseWord) => boolean

export function hasLazyDerivedGroups(word: JapaneseWord): boolean {
  const proto = Object.getPrototypeOf(word)
  if (proto === compactWordPrototype) {
    return !Object.hasOwn(word, "groups")
  }
  const ownDescriptor = Object.getOwnPropertyDescriptor(word, "groups")
  if (ownDescriptor !== undefined) {
    return ownDescriptor.get === lazyGroups.get
  }
  if (proto === Object.prototype || proto === null) {
    return false
  }
  return Object.getOwnPropertyDescriptor(proto, "groups")?.get === lazyGroups.get
}

export function createWordGroupMatcher(selectedGroups: readonly string[]): WordGroupMatcher {
  if (selectedGroups.length === 0) {
    return () => false
  }
  const selectedGroupSet = new Set(selectedGroups)
  let allowedLo = 0
  let allowedHi = 0
  for (let i = 0; i < selectedGroups.length; i += 1) {
    const idx = groupIdToIndex.get(selectedGroups[i]!)
    if (idx !== undefined) {
      if (idx < 32) {
        allowedLo = (allowedLo | (1 << idx)) >>> 0
      } else {
        allowedHi = (allowedHi | (1 << (idx - 32))) >>> 0
      }
    }
  }
  const allDictionaryGroupsSelected = allowedLo === allGroupsLo && allowedHi === allGroupsHi
  const disallowedLo = ~allowedLo
  const disallowedHi = ~allowedHi

  return (word: JapaneseWord): boolean => {
    if (hasLazyDerivedGroups(word)) {
      if (allDictionaryGroupsSelected) return true
      const kana = word.kana
      const len = kana.length
      for (let i = 0; i < len; i += 1) {
        const c1 = kana.charCodeAt(i)
        const off1 = c1 - KANA_START
        if (off1 >= 0 && off1 < KANA_RANGE) {
          if (((singleGroupLo[off1]! & disallowedLo) | (singleGroupHi[off1]! & disallowedHi)) !== 0) {
            return false
          }
          if (i + 1 < len) {
            const c2 = kana.charCodeAt(i + 1)
            const off2 = c2 - KANA_START
            if (off2 >= 0 && off2 < KANA_RANGE && isSecondKanaChar[off2]) {
              const m = multiGroupMap.get((c1 << 16) | c2)
              if (m && (((m[0] & disallowedLo) | (m[1] & disallowedHi)) !== 0)) {
                return false
              }
            }
          }
        }
      }
      return true
    }

    const groups = word.groups
    for (let g = 0; g < groups.length; g += 1) {
      if (!selectedGroupSet.has(groups[g]!)) {
        return false
      }
    }
    return true
  }
}

function createCompactWord(kana: string, type: JapaneseWord["type"], romaji?: string, groups?: string[]): JapaneseWord {
  const word = { kana, type } as JapaneseWord
  if (romaji === undefined) Object.defineProperty(word, "romaji", lazyRomaji)
  else word.romaji = romaji
  if (groups === undefined) Object.defineProperty(word, "groups", lazyGroups)
  else word.groups = groups
  return word
}

function createTransferWord(kana: string, type: JapaneseWord["type"], romaji?: string, groups?: string[]): TransferWord {
  const word: TransferWord = { kana, type }
  if (romaji !== undefined) word.romaji = romaji
  if (groups !== undefined) word.groups = groups
  return word
}

function decodeV2WordList(
  rawList: unknown,
  defaultType: "hiragana" | "katakana",
  plainWords: true,
): TransferWord[]
function decodeV2WordList(
  rawList: unknown,
  defaultType: "hiragana" | "katakana",
  plainWords?: false,
): JapaneseWord[]
function decodeV2WordList(
  rawList: unknown,
  defaultType: "hiragana" | "katakana",
  plainWords = false,
): TransferWord[] {
  if (!Array.isArray(rawList)) throw new WordsetError("validation")

  const words: TransferWord[] = new Array(rawList.length)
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

    const word = plainWords
      ? createTransferWord(kana, type, explicitRomaji, explicitGroups)
      : createCompactWord(kana, type, explicitRomaji, explicitGroups)

    if (tuple.length === 7) {
      if (!Number.isSafeInteger(tuple[6]) || tuple[6] < 0) throw new WordsetError("validation")
      word.length = tuple[6]
    }
    if (typeof meaning === "string") word.meaning = meaning
    if (typeof kanji === "string") word.kanji = kanji
    words[i] = word
  }

  return words
}

function decodeCompactWordsetInternal(value: unknown, plainWords: true): TransferWordSets
function decodeCompactWordsetInternal(value: unknown, plainWords: false): WordSets
function decodeCompactWordsetInternal(value: unknown, plainWords: boolean): TransferWordSets {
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
    const hiraganaWords = plainWords
      ? decodeV2WordList(value.hiraganaWords, "hiragana", true)
      : decodeV2WordList(value.hiraganaWords, "hiragana", false)
    const katakanaWords = plainWords
      ? decodeV2WordList(value.katakanaWords, "katakana", true)
      : decodeV2WordList(value.katakanaWords, "katakana", false)
    const decoded: TransferWordSets = {
      version: value.version as number,
      hiraganaWords,
      katakanaWords,
    }
    if (value.bothForms !== undefined) {
      decoded.bothForms = plainWords
        ? decodeV2WordList(value.bothForms, "katakana", true)
        : decodeV2WordList(value.bothForms, "katakana", false)
    } else if (value.deriveBothForms === true) {
      installLazyBothForms(decoded as WordSets)
    }
    return decoded
  }

  throw new WordsetError("validation")
}

export function decodeCompactWordset(value: unknown): WordSets {
  return decodeCompactWordsetInternal(value, false)
}

export function decodeCompactWordsetForTransfer(value: unknown): TransferWordSets {
  return decodeCompactWordsetInternal(value, true)
}


function lazyBothFormsGetter(this: WordSets): JapaneseWord[] {
  const derived = deriveBothForms(this.hiraganaWords, this.katakanaWords)
  Object.defineProperty(this, "bothForms", {
    value: derived,
    enumerable: true,
    writable: true,
    configurable: true,
  })
  return derived
}

export function installLazyBothForms(decoded: WordSets) {
  Object.defineProperty(decoded, "bothForms", {
    enumerable: true,
    configurable: true,
    get: lazyBothFormsGetter,
  })
}

export function hasLazyDerivedBothForms(wordSets: Pick<WordSets, "bothForms">): boolean {
  return Object.getOwnPropertyDescriptor(wordSets, "bothForms")?.get === lazyBothFormsGetter
}

// Structured cloning invokes enumerable getters. The worker decodes plain
// transfer records directly and the main thread attaches a shared prototype.
export type TransferWord = Omit<JapaneseWord, "romaji" | "groups"> & Partial<Pick<JapaneseWord, "romaji" | "groups">>

export type TransferWordSets = Omit<WordSets, "hiraganaWords" | "katakanaWords" | "bothForms"> & {
  hiraganaWords: TransferWord[]
  katakanaWords: TransferWord[]
  bothForms?: TransferWord[]
}

type CompactWordConstructor = new (word: TransferWord) => JapaneseWord

function CompactWordImpl(this: TransferWord, word: TransferWord) {
  this.kana = word.kana
  this.type = word.type
  const meaning = word.meaning
  if (meaning !== undefined) this.meaning = meaning
  const kanji = word.kanji
  if (kanji !== undefined) this.kanji = kanji
  const length = word.length
  if (length !== undefined) this.length = length
}
CompactWordImpl.prototype = compactWordPrototype
const CompactWord = CompactWordImpl as unknown as CompactWordConstructor

export function restoreTransferWord(word: TransferWord): JapaneseWord {
  if (word.romaji === undefined && word.groups === undefined) {
    return new CompactWord(word)
  }
  if (word.romaji === undefined || word.groups === undefined) {
    Object.setPrototypeOf(word, compactWordPrototype)
  }
  return word as JapaneseWord
}
