/** Validate complete persisted/downloaded datasets without changing their contents. */
import type { WordSets } from "./contracts"
import {
  decodeCompactWordset,
  decodeCompactWordsetForTransfer,
  EMPTY_ROMAJI_KANA_RE,
  isCompactWordset,
  type TransferWordSets,
} from "./compact"
import { WordsetError } from "./errors"

const WORD_LIST_KEYS = ["hiraganaWords", "katakanaWords", "bothForms"] as const
const CHECKSUM_RE = /^[a-f0-9]{64}$/

const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

export function validateWordsetForTransfer(value: unknown): TransferWordSets {
  if (isCompactWordset(value)) {
    return decodeCompactWordsetForTransfer(value)
  }
  return validateWordset(value)
}

export function validateWordset(value: unknown): WordSets {
  if (isCompactWordset(value)) {
    return decodeCompactWordset(value)
  }
  if (
    !object(value) ||
    !Number.isSafeInteger(value.version) ||
    Number(value.version) <= 0 ||
    (value.assetChecksum !== undefined &&
      (typeof value.assetChecksum !== "string" || !CHECKSUM_RE.test(value.assetChecksum)))
  ) {
    throw new WordsetError("validation")
  }
  for (let k = 0; k < WORD_LIST_KEYS.length; k += 1) {
    const key = WORD_LIST_KEYS[k]!
    const words = value[key]
    if (key === "bothForms" && words === undefined) continue
    if (!Array.isArray(words)) throw new WordsetError("validation")
    for (let i = 0; i < words.length; i += 1) {
      const word = words[i]
      if (
        !object(word) ||
        typeof word.kana !== "string" ||
        !word.kana.trim() ||
        typeof word.romaji !== "string" ||
        (!word.romaji.trim() &&
          !(
            word.romaji === "" &&
            EMPTY_ROMAJI_KANA_RE.test(word.kana) &&
            Array.isArray(word.groups) &&
            word.groups.length === 0
          )) ||
        (word.type !== "hiragana" && word.type !== "katakana") ||
        !Array.isArray(word.groups) ||
        (word.meaning !== undefined && typeof word.meaning !== "string") ||
        (word.kanji !== undefined && typeof word.kanji !== "string") ||
        (word.length !== undefined && (!Number.isSafeInteger(word.length) || Number(word.length) < 0))
      ) {
        throw new WordsetError("validation")
      }
      const groups = word.groups
      for (let g = 0; g < groups.length; g += 1) {
        if (typeof groups[g] !== "string") throw new WordsetError("validation")
      }
    }
  }
  return value as WordSets
}
