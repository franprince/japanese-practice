/** Kana conversion; changing spelling rules belongs here, not in question state. */
import { getKanaRomajiMapSync } from "./kana-dictionary-loader"

const KANA_START = 0x3040
const KANA_RANGE = 0xc0 // 0x3040..0x30ff

export interface KanaRomajiTables {
  readonly singleRomaji: readonly string[]
  readonly hasSingleRomaji: Uint8Array
  readonly isSecondKanaChar: Uint8Array
  readonly multiRomaji: ReadonlyMap<number, string>
  readonly extraSingleRomaji: ReadonlyMap<number, string>
  readonly hasNonKanaSecondChar: boolean
}

export function buildKanaRomajiTables(kanaRomajiMap: Record<string, string>): KanaRomajiTables {
  const singleRomaji: string[] = new Array(KANA_RANGE).fill("")
  const hasSingleRomaji = new Uint8Array(KANA_RANGE)
  const isSecondKanaChar = new Uint8Array(KANA_RANGE)
  const multiRomaji = new Map<number, string>()
  const extraSingleRomaji = new Map<number, string>()
  let hasNonKanaSecondChar = false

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
    if (!romajiVal) continue
    if (kanaKey.length === 2) {
      const c1 = kanaKey.charCodeAt(0)
      const c2 = kanaKey.charCodeAt(1)
      const off2 = c2 - KANA_START
      if (off2 >= 0 && off2 < KANA_RANGE) isSecondKanaChar[off2] = 1
      else hasNonKanaSecondChar = true
      multiRomaji.set((c1 << 16) | c2, romajiVal)
    } else if (kanaKey.length === 1) {
      const c1 = kanaKey.charCodeAt(0)
      const off1 = c1 - KANA_START
      if (off1 < 0 || off1 >= KANA_RANGE) {
        extraSingleRomaji.set(c1, romajiVal)
      }
    }
  }

  return {
    singleRomaji,
    hasSingleRomaji,
    isSecondKanaChar,
    multiRomaji,
    extraSingleRomaji,
    hasNonKanaSecondChar,
  }
}

export function hasRomajiWithTables(text: string, tables: KanaRomajiTables): boolean {
  const normalized = text || ""
  const len = normalized.length
  const { hasSingleRomaji, isSecondKanaChar, multiRomaji, extraSingleRomaji, hasNonKanaSecondChar } = tables
  for (let i = 0; i < len; i += 1) {
    const c1 = normalized.charCodeAt(i)
    if (c1 === 0x3063 || c1 === 0x30c3 || c1 === 0x30fc) {
      continue
    }
    const off1 = c1 - KANA_START
    if (off1 >= 0 && off1 < KANA_RANGE) {
      if (hasSingleRomaji[off1]) return true
    } else if (extraSingleRomaji.size > 0) {
      const mapped = extraSingleRomaji.get(c1)
      if (mapped && mapped.trim()) return true
    }
    if (i + 1 < len) {
      const c2 = normalized.charCodeAt(i + 1)
      const off2 = c2 - KANA_START
      if (
        (off2 >= 0 && off2 < KANA_RANGE && isSecondKanaChar[off2]) ||
        (hasNonKanaSecondChar && (off2 < 0 || off2 >= KANA_RANGE))
      ) {
        const m = multiRomaji.get((c1 << 16) | c2)
        if (m && m.trim()) return true
      }
    }
  }
  return false
}

export function convertKanaWithTables(text: string, tables: KanaRomajiTables): string {
  const normalized = text || ""
  const len = normalized.length
  if (len === 0) return ""

  const { singleRomaji, isSecondKanaChar, multiRomaji, extraSingleRomaji, hasNonKanaSecondChar } = tables
  let romaji = ""
  let i = 0

  while (i < len) {
    const c1 = normalized.charCodeAt(i)

    if (c1 === 0x3063 || c1 === 0x30c3) {
      let nextMapped = ""
      if (i + 1 < len) {
        const n1 = normalized.charCodeAt(i + 1)
        if (i + 2 < len) {
          const n2 = normalized.charCodeAt(i + 2)
          const off2 = n2 - KANA_START
          if (
            (off2 >= 0 && off2 < KANA_RANGE && isSecondKanaChar[off2]) ||
            (hasNonKanaSecondChar && (off2 < 0 || off2 >= KANA_RANGE))
          ) {
            nextMapped = multiRomaji.get((n1 << 16) | n2) ?? ""
          }
        }
        if (!nextMapped) {
          const off1 = n1 - KANA_START
          if (off1 >= 0 && off1 < KANA_RANGE) nextMapped = singleRomaji[off1]!
          else if (extraSingleRomaji.size > 0) nextMapped = extraSingleRomaji.get(n1) ?? ""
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
      const c2 = normalized.charCodeAt(i + 1)
      const off2 = c2 - KANA_START
      if (
        (off2 >= 0 && off2 < KANA_RANGE && isSecondKanaChar[off2]) ||
        (hasNonKanaSecondChar && (off2 < 0 || off2 >= KANA_RANGE))
      ) {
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
    else if (extraSingleRomaji.size > 0) romaji += extraSingleRomaji.get(c1) ?? ""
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

let cachedLoaderMap: Record<string, string> | null = null
let cachedLoaderTables: KanaRomajiTables | null = null

function isEmptyRecord(record: Record<string, string>): boolean {
  for (const key in record) {
    if (Object.prototype.hasOwnProperty.call(record, key)) return false
  }
  return true
}

export const kanaToRomaji = (text: string) => convertKanaToRomaji(text, getKanaRomajiMapSync())

export const convertKanaToRomaji = (text: string, kanaRomajiMap: Record<string, string>) => {
  if (!text) return ""
  if (cachedLoaderTables && kanaRomajiMap === cachedLoaderMap) {
    return convertKanaWithTables(text, cachedLoaderTables)
  }
  if (isEmptyRecord(kanaRomajiMap)) return ""
  const loaderMap = getKanaRomajiMapSync()
  if (kanaRomajiMap === loaderMap) {
    cachedLoaderMap = loaderMap
    cachedLoaderTables = buildKanaRomajiTables(loaderMap)
    return convertKanaWithTables(text, cachedLoaderTables)
  }
  return convertKanaWithTables(text, buildKanaRomajiTables(kanaRomajiMap))
}
