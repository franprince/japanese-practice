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
export const COMPACT_WORDSET_BINARY_FORMAT = "compact-bin-v1" as const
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

function deriveWordRomaji(text: string): string {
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

export function hasLazyDerivedBothForms(wordSets: Pick<TransferWordSets, "bothForms">): boolean {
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

const BINARY_MAGIC_0 = 0x4e // 'N'
const BINARY_MAGIC_1 = 0x52 // 'R'
const BINARY_MAGIC_2 = 0x57 // 'W'
const BINARY_MAGIC_3 = 0x42 // 'B'
const BINARY_FORMAT_VERSION = 1
const BINARY_HEADER_BYTES = 72

const HEADER_FLAG_HAS_CHECKSUM = 1 << 0
const HEADER_FLAG_HAS_BOTH_FORMS = 1 << 1
const HEADER_FLAG_DERIVE_BOTH_FORMS = 1 << 2
const HEADER_FLAG_KANA_NUL_SEPARATED = 1 << 3
const HEADER_FLAG_MEANING_NUL_SEPARATED = 1 << 4
const HEADER_FLAG_KANJI_NUL_SEPARATED = 1 << 5
const HEADER_FLAG_VALID_MASK =
  HEADER_FLAG_HAS_CHECKSUM |
  HEADER_FLAG_HAS_BOTH_FORMS |
  HEADER_FLAG_DERIVE_BOTH_FORMS |
  HEADER_FLAG_KANA_NUL_SEPARATED |
  HEADER_FLAG_MEANING_NUL_SEPARATED |
  HEADER_FLAG_KANJI_NUL_SEPARATED

const WORD_FLAG_TYPE_KATAKANA = 1 << 0
const WORD_FLAG_HAS_MEANING = 1 << 1
const WORD_FLAG_HAS_KANJI = 1 << 2
const WORD_FLAG_HAS_ROMAJI_OVERRIDE = 1 << 3
const WORD_FLAG_HAS_GROUPS_OVERRIDE = 1 << 4
const WORD_FLAG_HAS_LENGTH_OVERRIDE = 1 << 5
const WORD_FLAG_RESERVED_MASK = 0xc0

const BINARY_CHECKSUM_RE = /^[a-f0-9]{64}$/
const utf8Encoder = new TextEncoder()
// The columns contain independent fields, so a leading U+FEFF is data.
const utf8Decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })

function decodeUtf8(bytes: Uint8Array): string {
  try {
    return utf8Decoder.decode(bytes)
  } catch (error) {
    throw new WordsetError("validation", error)
  }
}

const align4 = (offset: number): number => Math.ceil(offset / 4) * 4

type PackedStringColumn = {
  bytes: Uint8Array
  offsets: Uint32Array
  nulSeparated: boolean
}

function packStringColumn(strings: string[], hasInternalNul: boolean): PackedStringColumn {
  const count = strings.length
  const offsets = new Uint32Array(count + 1)
  if (count === 0) {
    return { bytes: new Uint8Array(0), offsets, nulSeparated: true }
  }
  if (!hasInternalNul) {
    const bytes = utf8Encoder.encode(strings.join("\0"))
    offsets[0] = 0
    let entryIndex = 1
    let pos = bytes.indexOf(0, 0)
    while (pos !== -1) {
      offsets[entryIndex] = pos + 1
      entryIndex += 1
      pos = bytes.indexOf(0, pos + 1)
    }
    offsets[count] = bytes.byteLength
    return { bytes, offsets, nulSeparated: true }
  }
  const encodedParts = new Array<Uint8Array>(count)
  let totalBytes = 0
  for (let i = 0; i < count; i += 1) {
    offsets[i] = totalBytes
    const encoded = utf8Encoder.encode(strings[i]!)
    encodedParts[i] = encoded
    totalBytes += encoded.byteLength
  }
  offsets[count] = totalBytes
  const bytes = new Uint8Array(totalBytes)
  let pos = 0
  for (let i = 0; i < count; i += 1) {
    const part = encodedParts[i]!
    bytes.set(part, pos)
    pos += part.byteLength
  }
  return { bytes, offsets, nulSeparated: false }
}

function decodeStringColumn(
  bytes: Uint8Array,
  offsets: Uint32Array,
  count: number,
  nulSeparated: boolean,
): string[] {
  if (count === 0) {
    if (offsets.length !== 1 || offsets[0] !== 0 || bytes.byteLength !== 0) {
      throw new WordsetError("validation")
    }
    return []
  }
  if (offsets.length !== count + 1 || offsets[0] !== 0 || offsets[count] !== bytes.byteLength) {
    throw new WordsetError("validation")
  }
  if (nulSeparated) {
    let prev = 0
    for (let i = 1; i < count; i += 1) {
      const next = offsets[i]!
      if (next <= prev || next > bytes.byteLength || bytes[next - 1] !== 0) {
        throw new WordsetError("validation")
      }
      prev = next
    }
    if (offsets[count]! < prev) {
      throw new WordsetError("validation")
    }
    const parts = decodeUtf8(bytes).split("\0")
    if (parts.length !== count) {
      throw new WordsetError("validation")
    }
    return parts
  }
  const out = new Array<string>(count)
  let prev = 0
  for (let i = 0; i < count; i += 1) {
    const next = offsets[i + 1]!
    if (next < prev || next > bytes.byteLength) {
      throw new WordsetError("validation")
    }
    out[i] = decodeUtf8(bytes.subarray(prev, next))
    prev = next
  }
  return out
}

function readOwnDataProperty<T>(target: object, key: string): T | undefined {
  if (!Object.hasOwn(target, key)) return undefined
  const desc = Object.getOwnPropertyDescriptor(target, key)
  if (!desc || desc.get !== undefined) return undefined
  return desc.value as T | undefined
}

function binaryLayout({
    checksumByteLength, totalWords, kanaBytesLength, meaningBytesLength,
    kanjiBytesLength, romajiOverrideCount, groupsOverrideCount, groupsOverrideTotalItems,
    lengthOverrideCount, overrideStringBytesLength,
}: {
  checksumByteLength: number
  totalWords: number
  kanaBytesLength: number
  meaningBytesLength: number
  kanjiBytesLength: number
  romajiOverrideCount: number
  groupsOverrideCount: number
  groupsOverrideTotalItems: number
  lengthOverrideCount: number
  overrideStringBytesLength: number
}) {
  let cursor = BINARY_HEADER_BYTES
  const checksumOffset = cursor
  cursor += checksumByteLength
  const flagsOffset = cursor
  cursor += totalWords
  cursor = align4(cursor)

  const offsetTableBytes = (totalWords + 1) * 4
  const kanaOffsetsPos = cursor
  cursor += offsetTableBytes
  const meaningOffsetsPos = cursor
  cursor += offsetTableBytes
  const kanjiOffsetsPos = cursor
  cursor += offsetTableBytes

  const kanaBytesPos = cursor
  cursor += kanaBytesLength
  const meaningBytesPos = cursor
  cursor += meaningBytesLength
  const kanjiBytesPos = cursor
  cursor += kanjiBytesLength
  cursor = align4(cursor)

  const romajiIndicesPos = cursor
  cursor += romajiOverrideCount * 4
  const romajiOffsetsPos = cursor
  cursor += (romajiOverrideCount + 1) * 4
  const groupsIndicesPos = cursor
  cursor += groupsOverrideCount * 4
  const groupsCountsPos = cursor
  cursor += groupsOverrideCount * 4
  const groupsOffsetsPos = cursor
  cursor += (groupsOverrideTotalItems + 1) * 4
  const lengthIndicesPos = cursor
  cursor += lengthOverrideCount * 4
  const lengthValuesPos = cursor
  cursor += lengthOverrideCount * 4
  const overrideBytesPos = cursor
  cursor += overrideStringBytesLength
  return {
    checksumOffset, flagsOffset, kanaOffsetsPos, meaningOffsetsPos,
    kanjiOffsetsPos, kanaBytesPos, meaningBytesPos, kanjiBytesPos,
    romajiIndicesPos, romajiOffsetsPos, groupsIndicesPos, groupsCountsPos,
    groupsOffsetsPos, lengthIndicesPos, lengthValuesPos, overrideBytesPos,
    cursor,
  }
}

export function encodeBinaryWordset(wordset: TransferWordSets): Uint8Array {
  if (!Number.isSafeInteger(wordset.version) || wordset.version <= 0) {
    throw new WordsetError("validation")
  }
  const checksum = wordset.assetChecksum
  if (checksum !== undefined && !BINARY_CHECKSUM_RE.test(checksum)) {
    throw new WordsetError("validation")
  }

  const deriveBoth = hasLazyDerivedBothForms(wordset)
  const bothForms = deriveBoth ? undefined : wordset.bothForms
  const hiraganaWords = wordset.hiraganaWords
  const katakanaWords = wordset.katakanaWords
  const hiraganaCount = hiraganaWords.length
  const katakanaCount = katakanaWords.length
  const bothFormsCount = bothForms ? bothForms.length : 0
  const totalWords = hiraganaCount + katakanaCount + bothFormsCount

  const flags = new Uint8Array(totalWords)
  const kanaStrings = new Array<string>(totalWords)
  const meaningStrings = new Array<string>(totalWords)
  const kanjiStrings = new Array<string>(totalWords)

  let kanaHasNul = false
  let meaningHasNul = false
  let kanjiHasNul = false

  const romajiWordIndices: number[] = []
  const romajiStrings: string[] = []
  const groupsWordIndices: number[] = []
  const groupsItemCounts: number[] = []
  const groupsFlatStrings: string[] = []
  const lengthWordIndices: number[] = []
  const lengthValues: number[] = []

  const lists: readonly TransferWord[][] = bothForms
    ? [hiraganaWords, katakanaWords, bothForms]
    : [hiraganaWords, katakanaWords]

  let wordIdx = 0
  for (let l = 0; l < lists.length; l += 1) {
    const list = lists[l]!
    for (let i = 0; i < list.length; i += 1) {
      const word = list[i]!
      let flag = word.type === "katakana" ? WORD_FLAG_TYPE_KATAKANA : 0

      const kana = word.kana
      if (!kanaHasNul && kana.includes("\0")) kanaHasNul = true
      kanaStrings[wordIdx] = kana

      if (word.meaning !== undefined) {
        flag |= WORD_FLAG_HAS_MEANING
        if (!meaningHasNul && word.meaning.includes("\0")) meaningHasNul = true
        meaningStrings[wordIdx] = word.meaning
      } else {
        meaningStrings[wordIdx] = ""
      }

      if (word.kanji !== undefined) {
        flag |= WORD_FLAG_HAS_KANJI
        if (!kanjiHasNul && word.kanji.includes("\0")) kanjiHasNul = true
        kanjiStrings[wordIdx] = word.kanji
      } else {
        kanjiStrings[wordIdx] = ""
      }

      // Inspect own data descriptors without invoking lazy getters.
      const ownRomaji = readOwnDataProperty<string>(word, "romaji")
      if (ownRomaji !== undefined) {
        flag |= WORD_FLAG_HAS_ROMAJI_OVERRIDE
        romajiWordIndices.push(wordIdx)
        romajiStrings.push(ownRomaji)
      }

      const ownGroups = readOwnDataProperty<string[]>(word, "groups")
      if (ownGroups !== undefined) {
        flag |= WORD_FLAG_HAS_GROUPS_OVERRIDE
        groupsWordIndices.push(wordIdx)
        groupsItemCounts.push(ownGroups.length)
        for (let g = 0; g < ownGroups.length; g += 1) {
          groupsFlatStrings.push(ownGroups[g]!)
        }
      }

      if (word.length !== undefined) {
        if (!Number.isSafeInteger(word.length) || word.length < 0 || word.length > 0xffffffff) {
          throw new WordsetError("validation")
        }
        flag |= WORD_FLAG_HAS_LENGTH_OVERRIDE
        lengthWordIndices.push(wordIdx)
        lengthValues.push(word.length)
      }

      flags[wordIdx] = flag
      wordIdx += 1
    }
  }

  const kanaCol = packStringColumn(kanaStrings, kanaHasNul)
  const meaningCol = packStringColumn(meaningStrings, meaningHasNul)
  const kanjiCol = packStringColumn(kanjiStrings, kanjiHasNul)

  // Pack sparse override strings (romaji overrides followed by flattened groups overrides).
  const romajiOverrideCount = romajiWordIndices.length
  const groupsOverrideCount = groupsWordIndices.length
  const groupsOverrideTotalItems = groupsFlatStrings.length
  const lengthOverrideCount = lengthWordIndices.length

  const romajiStringOffsets = new Uint32Array(romajiOverrideCount + 1)
  const groupsStringOffsets = new Uint32Array(groupsOverrideTotalItems + 1)
  const overrideEncodedParts = new Array<Uint8Array>(romajiOverrideCount + groupsOverrideTotalItems)
  let overrideBytesTotal = 0

  for (let i = 0; i < romajiOverrideCount; i += 1) {
    romajiStringOffsets[i] = overrideBytesTotal
    const encoded = utf8Encoder.encode(romajiStrings[i]!)
    overrideEncodedParts[i] = encoded
    overrideBytesTotal += encoded.byteLength
  }
  romajiStringOffsets[romajiOverrideCount] = overrideBytesTotal

  for (let i = 0; i < groupsOverrideTotalItems; i += 1) {
    groupsStringOffsets[i] = overrideBytesTotal
    const encoded = utf8Encoder.encode(groupsFlatStrings[i]!)
    overrideEncodedParts[romajiOverrideCount + i] = encoded
    overrideBytesTotal += encoded.byteLength
  }
  groupsStringOffsets[groupsOverrideTotalItems] = overrideBytesTotal

  const checksumBytes = checksum !== undefined ? utf8Encoder.encode(checksum) : new Uint8Array(0)

  const {
    checksumOffset, flagsOffset, kanaOffsetsPos, meaningOffsetsPos,
    kanjiOffsetsPos, kanaBytesPos, meaningBytesPos, kanjiBytesPos,
    romajiIndicesPos, romajiOffsetsPos, groupsIndicesPos, groupsCountsPos,
    groupsOffsetsPos, lengthIndicesPos, lengthValuesPos, overrideBytesPos,
    cursor,
  } = binaryLayout({
    checksumByteLength: checksumBytes.byteLength, totalWords, kanaBytesLength: kanaCol.bytes.byteLength, meaningBytesLength: meaningCol.bytes.byteLength,
    kanjiBytesLength: kanjiCol.bytes.byteLength, romajiOverrideCount, groupsOverrideCount, groupsOverrideTotalItems,
    lengthOverrideCount, overrideStringBytesLength: overrideBytesTotal,
  })

  const buffer = new ArrayBuffer(cursor)
  const out = new Uint8Array(buffer)
  const view = new DataView(buffer)

  let headerFlags = 0
  if (checksum !== undefined) headerFlags |= HEADER_FLAG_HAS_CHECKSUM
  if (bothForms !== undefined) headerFlags |= HEADER_FLAG_HAS_BOTH_FORMS
  if (deriveBoth) headerFlags |= HEADER_FLAG_DERIVE_BOTH_FORMS
  if (kanaCol.nulSeparated) headerFlags |= HEADER_FLAG_KANA_NUL_SEPARATED
  if (meaningCol.nulSeparated) headerFlags |= HEADER_FLAG_MEANING_NUL_SEPARATED
  if (kanjiCol.nulSeparated) headerFlags |= HEADER_FLAG_KANJI_NUL_SEPARATED

  out[0] = BINARY_MAGIC_0
  out[1] = BINARY_MAGIC_1
  out[2] = BINARY_MAGIC_2
  out[3] = BINARY_MAGIC_3
  view.setUint32(4, BINARY_FORMAT_VERSION, true)
  view.setUint32(8, headerFlags, true)
  view.setUint32(12, 0, true)
  view.setFloat64(16, wordset.version, true)
  view.setUint32(24, hiraganaCount, true)
  view.setUint32(28, katakanaCount, true)
  view.setUint32(32, bothFormsCount, true)
  view.setUint32(36, kanaCol.bytes.byteLength, true)
  view.setUint32(40, meaningCol.bytes.byteLength, true)
  view.setUint32(44, kanjiCol.bytes.byteLength, true)
  view.setUint32(48, romajiOverrideCount, true)
  view.setUint32(52, groupsOverrideCount, true)
  view.setUint32(56, lengthOverrideCount, true)
  view.setUint32(60, overrideBytesTotal, true)
  view.setUint32(64, groupsOverrideTotalItems, true)
  view.setUint32(68, checksumBytes.byteLength, true)

  if (checksumBytes.byteLength > 0) {
    out.set(checksumBytes, checksumOffset)
  }
  out.set(flags, flagsOffset)

  new Uint32Array(buffer, kanaOffsetsPos, totalWords + 1).set(kanaCol.offsets)
  new Uint32Array(buffer, meaningOffsetsPos, totalWords + 1).set(meaningCol.offsets)
  new Uint32Array(buffer, kanjiOffsetsPos, totalWords + 1).set(kanjiCol.offsets)

  out.set(kanaCol.bytes, kanaBytesPos)
  out.set(meaningCol.bytes, meaningBytesPos)
  out.set(kanjiCol.bytes, kanjiBytesPos)

  if (romajiOverrideCount > 0) {
    new Uint32Array(buffer, romajiIndicesPos, romajiOverrideCount).set(romajiWordIndices)
  }
  new Uint32Array(buffer, romajiOffsetsPos, romajiOverrideCount + 1).set(romajiStringOffsets)
  if (groupsOverrideCount > 0) {
    new Uint32Array(buffer, groupsIndicesPos, groupsOverrideCount).set(groupsWordIndices)
    new Uint32Array(buffer, groupsCountsPos, groupsOverrideCount).set(groupsItemCounts)
  }
  new Uint32Array(buffer, groupsOffsetsPos, groupsOverrideTotalItems + 1).set(groupsStringOffsets)
  if (lengthOverrideCount > 0) {
    new Uint32Array(buffer, lengthIndicesPos, lengthOverrideCount).set(lengthWordIndices)
    new Uint32Array(buffer, lengthValuesPos, lengthOverrideCount).set(lengthValues)
  }

  let overridePos = overrideBytesPos
  for (let i = 0; i < overrideEncodedParts.length; i += 1) {
    const part = overrideEncodedParts[i]!
    out.set(part, overridePos)
    overridePos += part.byteLength
  }

  return out
}

export function decodeBinaryWordset(
  inputBytes: Uint8Array,
  expected?: { version?: number; assetChecksum?: string },
): WordSets {
  if (inputBytes.byteLength < BINARY_HEADER_BYTES) {
    throw new WordsetError("validation")
  }
  // Ensure 4-byte alignment for zero-copy Uint32Array views when given an unaligned subarray.
  const bytes = inputBytes.byteOffset % 4 === 0 ? inputBytes : inputBytes.slice()
  const baseOffset = bytes.byteOffset
  const buffer = bytes.buffer

  if (
    bytes[0] !== BINARY_MAGIC_0 ||
    bytes[1] !== BINARY_MAGIC_1 ||
    bytes[2] !== BINARY_MAGIC_2 ||
    bytes[3] !== BINARY_MAGIC_3
  ) {
    throw new WordsetError("validation")
  }

  const view = new DataView(buffer, baseOffset, bytes.byteLength)
  const formatVersion = view.getUint32(4, true)
  if (formatVersion !== BINARY_FORMAT_VERSION) {
    throw new WordsetError("validation")
  }
  const headerFlags = view.getUint32(8, true)
  if ((headerFlags & ~HEADER_FLAG_VALID_MASK) !== 0) {
    throw new WordsetError("validation")
  }
  if (view.getUint32(12, true) !== 0) {
    throw new WordsetError("validation")
  }

  const hasChecksum = (headerFlags & HEADER_FLAG_HAS_CHECKSUM) !== 0
  const hasExplicitBothForms = (headerFlags & HEADER_FLAG_HAS_BOTH_FORMS) !== 0
  const shouldDeriveBothForms = (headerFlags & HEADER_FLAG_DERIVE_BOTH_FORMS) !== 0
  if (hasExplicitBothForms && shouldDeriveBothForms) {
    throw new WordsetError("validation")
  }

  const version = view.getFloat64(16, true)
  if (!Number.isSafeInteger(version) || version <= 0) {
    throw new WordsetError("validation")
  }
  if (expected?.version !== undefined && version !== expected.version) {
    throw new WordsetError("validation")
  }

  const hiraganaCount = view.getUint32(24, true)
  const katakanaCount = view.getUint32(28, true)
  const bothFormsCount = view.getUint32(32, true)
  if (!hasExplicitBothForms && bothFormsCount !== 0) {
    throw new WordsetError("validation")
  }
  const totalWords = hiraganaCount + katakanaCount + bothFormsCount
  if (!Number.isSafeInteger(totalWords)) {
    throw new WordsetError("validation")
  }

  const kanaBytesLength = view.getUint32(36, true)
  const meaningBytesLength = view.getUint32(40, true)
  const kanjiBytesLength = view.getUint32(44, true)
  const romajiOverrideCount = view.getUint32(48, true)
  const groupsOverrideCount = view.getUint32(52, true)
  const lengthOverrideCount = view.getUint32(56, true)
  const overrideStringBytesLength = view.getUint32(60, true)
  const groupsOverrideTotalItems = view.getUint32(64, true)
  const checksumByteLength = view.getUint32(68, true)

  if (hasChecksum ? checksumByteLength !== 64 : checksumByteLength !== 0) {
    throw new WordsetError("validation")
  }
  if (
    romajiOverrideCount > totalWords ||
    groupsOverrideCount > totalWords ||
    lengthOverrideCount > totalWords
  ) {
    throw new WordsetError("validation")
  }

  const {
    checksumOffset, flagsOffset, kanaOffsetsPos, meaningOffsetsPos,
    kanjiOffsetsPos, kanaBytesPos, meaningBytesPos, kanjiBytesPos,
    romajiIndicesPos, romajiOffsetsPos, groupsIndicesPos, groupsCountsPos,
    groupsOffsetsPos, lengthIndicesPos, lengthValuesPos, overrideBytesPos,
    cursor,
  } = binaryLayout({
    checksumByteLength, totalWords, kanaBytesLength, meaningBytesLength,
    kanjiBytesLength, romajiOverrideCount, groupsOverrideCount, groupsOverrideTotalItems,
    lengthOverrideCount, overrideStringBytesLength,
  })

  if (cursor !== bytes.byteLength) {
    throw new WordsetError("validation")
  }

  let assetChecksum: string | undefined
  if (hasChecksum) {
    assetChecksum = decodeUtf8(bytes.subarray(checksumOffset, checksumOffset + checksumByteLength))
    if (!BINARY_CHECKSUM_RE.test(assetChecksum)) {
      throw new WordsetError("validation")
    }
  }
  if (expected?.assetChecksum !== undefined) {
    if (assetChecksum !== undefined && assetChecksum !== expected.assetChecksum) {
      throw new WordsetError("validation")
    }
    assetChecksum = expected.assetChecksum
  }

  const flags = bytes.subarray(flagsOffset, flagsOffset + totalWords)
  const kanaOffsets = new Uint32Array(buffer, baseOffset + kanaOffsetsPos, totalWords + 1)
  const meaningOffsets = new Uint32Array(buffer, baseOffset + meaningOffsetsPos, totalWords + 1)
  const kanjiOffsets = new Uint32Array(buffer, baseOffset + kanjiOffsetsPos, totalWords + 1)

  const kanaStrings = decodeStringColumn(
    bytes.subarray(kanaBytesPos, kanaBytesPos + kanaBytesLength),
    kanaOffsets,
    totalWords,
    (headerFlags & HEADER_FLAG_KANA_NUL_SEPARATED) !== 0,
  )
  const meaningStrings = decodeStringColumn(
    bytes.subarray(meaningBytesPos, meaningBytesPos + meaningBytesLength),
    meaningOffsets,
    totalWords,
    (headerFlags & HEADER_FLAG_MEANING_NUL_SEPARATED) !== 0,
  )
  const kanjiStrings = decodeStringColumn(
    bytes.subarray(kanjiBytesPos, kanjiBytesPos + kanjiBytesLength),
    kanjiOffsets,
    totalWords,
    (headerFlags & HEADER_FLAG_KANJI_NUL_SEPARATED) !== 0,
  )

  const romajiWordIndices = new Uint32Array(buffer, baseOffset + romajiIndicesPos, romajiOverrideCount)
  const romajiStringOffsets = new Uint32Array(buffer, baseOffset + romajiOffsetsPos, romajiOverrideCount + 1)
  const groupsWordIndices = new Uint32Array(buffer, baseOffset + groupsIndicesPos, groupsOverrideCount)
  const groupsItemCounts = new Uint32Array(buffer, baseOffset + groupsCountsPos, groupsOverrideCount)
  const groupsStringOffsets = new Uint32Array(buffer, baseOffset + groupsOffsetsPos, groupsOverrideTotalItems + 1)
  const lengthWordIndices = new Uint32Array(buffer, baseOffset + lengthIndicesPos, lengthOverrideCount)
  const lengthValues = new Uint32Array(buffer, baseOffset + lengthValuesPos, lengthOverrideCount)
  const overrideStringBytes = bytes.subarray(overrideBytesPos, overrideBytesPos + overrideStringBytesLength)

  // Validate override offset tables and index monotonicity.
  if (romajiStringOffsets[0] !== 0) {
    throw new WordsetError("validation")
  }
  for (let i = 0; i < romajiOverrideCount; i += 1) {
    const idx = romajiWordIndices[i]!
    if (idx >= totalWords || (i > 0 && idx <= romajiWordIndices[i - 1]!)) {
      throw new WordsetError("validation")
    }
    const start = romajiStringOffsets[i]!
    const end = romajiStringOffsets[i + 1]!
    if (end < start || end > overrideStringBytesLength) {
      throw new WordsetError("validation")
    }
  }
  const romajiBytesEnd = romajiStringOffsets[romajiOverrideCount]!
  if (groupsStringOffsets[0] !== romajiBytesEnd) {
    throw new WordsetError("validation")
  }
  let groupItemsSum = 0
  for (let i = 0; i < groupsOverrideCount; i += 1) {
    const idx = groupsWordIndices[i]!
    if (idx >= totalWords || (i > 0 && idx <= groupsWordIndices[i - 1]!)) {
      throw new WordsetError("validation")
    }
    groupItemsSum += groupsItemCounts[i]!
  }
  if (groupItemsSum !== groupsOverrideTotalItems) {
    throw new WordsetError("validation")
  }
  for (let i = 0; i < groupsOverrideTotalItems; i += 1) {
    const start = groupsStringOffsets[i]!
    const end = groupsStringOffsets[i + 1]!
    if (end < start || end > overrideStringBytesLength) {
      throw new WordsetError("validation")
    }
  }
  if (groupsStringOffsets[groupsOverrideTotalItems] !== overrideStringBytesLength) {
    throw new WordsetError("validation")
  }
  for (let i = 0; i < lengthOverrideCount; i += 1) {
    const idx = lengthWordIndices[i]!
    if (idx >= totalWords || (i > 0 && idx <= lengthWordIndices[i - 1]!)) {
      throw new WordsetError("validation")
    }
  }

  let romajiCursor = 0
  let groupsCursor = 0
  let groupsFlatCursor = 0
  let lengthCursor = 0
  let globalIndex = 0

  const hydrateList = (count: number): JapaneseWord[] => {
    const list = new Array<JapaneseWord>(count)
    for (let i = 0; i < count; i += 1) {
      const idx = globalIndex
      globalIndex += 1
      const flag = flags[idx]!
      if ((flag & WORD_FLAG_RESERVED_MASK) !== 0) {
        throw new WordsetError("validation")
      }
      const kana = kanaStrings[idx]!
      if (!kana || /^\s+$/.test(kana)) throw new WordsetError("validation")
      const type: JapaneseWord["type"] = (flag & WORD_FLAG_TYPE_KATAKANA) !== 0 ? "katakana" : "hiragana"
      const hasRomaji = (flag & WORD_FLAG_HAS_ROMAJI_OVERRIDE) !== 0
      const hasGroups = (flag & WORD_FLAG_HAS_GROUPS_OVERRIDE) !== 0

      let word: JapaneseWord
      if (!hasRomaji && !hasGroups) {
        word = Object.create(compactWordPrototype) as JapaneseWord
        word.kana = kana
        word.type = type
      } else {
        let romajiValue: string | undefined
        if (hasRomaji) {
          if (romajiCursor >= romajiOverrideCount || romajiWordIndices[romajiCursor] !== idx) {
            throw new WordsetError("validation")
          }
          romajiValue = decodeUtf8(
            overrideStringBytes.subarray(romajiStringOffsets[romajiCursor]!, romajiStringOffsets[romajiCursor + 1]!),
          )
          romajiCursor += 1
        }
        let groupsValue: string[] | undefined
        if (hasGroups) {
          if (groupsCursor >= groupsOverrideCount || groupsWordIndices[groupsCursor] !== idx) {
            throw new WordsetError("validation")
          }
          const groupCount = groupsItemCounts[groupsCursor]!
          groupsValue = new Array<string>(groupCount)
          for (let g = 0; g < groupCount; g += 1) {
            groupsValue[g] = decodeUtf8(
              overrideStringBytes.subarray(
                groupsStringOffsets[groupsFlatCursor]!,
                groupsStringOffsets[groupsFlatCursor + 1]!,
              ),
            )
            groupsFlatCursor += 1
          }
          groupsCursor += 1
        }

        if (romajiValue !== undefined && !/\S/.test(romajiValue)) {
          const validEmpty = romajiValue === "" && EMPTY_ROMAJI_KANA_RE.test(kana)
            && (groupsValue ?? deriveWordGroups(kana)).length === 0
          if (!validEmpty) throw new WordsetError("validation")
        }

        if (hasRomaji && hasGroups) {
          word = { kana, romaji: romajiValue!, type, groups: groupsValue! }
        } else {
          const partial: TransferWord = { kana, type }
          if (hasRomaji) partial.romaji = romajiValue!
          if (hasGroups) partial.groups = groupsValue!
          Object.setPrototypeOf(partial, compactWordPrototype)
          word = partial as JapaneseWord
        }
      }

      if ((flag & WORD_FLAG_HAS_MEANING) !== 0) {
        word.meaning = meaningStrings[idx]!
      }
      if ((flag & WORD_FLAG_HAS_KANJI) !== 0) {
        word.kanji = kanjiStrings[idx]!
      }
      if ((flag & WORD_FLAG_HAS_LENGTH_OVERRIDE) !== 0) {
        if (lengthCursor >= lengthOverrideCount || lengthWordIndices[lengthCursor] !== idx) {
          throw new WordsetError("validation")
        }
        word.length = lengthValues[lengthCursor]!
        lengthCursor += 1
      }
      list[i] = word
    }
    return list
  }

  const hiraganaWords = hydrateList(hiraganaCount)
  const katakanaWords = hydrateList(katakanaCount)
  const decoded: WordSets = {
    version,
    hiraganaWords,
    katakanaWords,
  }
  if (assetChecksum !== undefined) {
    decoded.assetChecksum = assetChecksum
  }
  if (hasExplicitBothForms) {
    decoded.bothForms = hydrateList(bothFormsCount)
  } else if (shouldDeriveBothForms) {
    installLazyBothForms(decoded)
  }

  if (
    romajiCursor !== romajiOverrideCount ||
    groupsCursor !== groupsOverrideCount ||
    groupsFlatCursor !== groupsOverrideTotalItems ||
    lengthCursor !== lengthOverrideCount
  ) {
    throw new WordsetError("validation")
  }

  return decoded
}
