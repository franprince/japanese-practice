import { isKana, isKatakana, toHiragana, toRomaji } from "wanakana"
import type { KanjiEntry } from "@/types/japanese"
import type { WordQuestion } from "@/lib/japanese/words"

const KANJI_RE = /[\u4e00-\u9faf\u3400-\u4dbf]/

/** Build a playable WordQuestion from Text Analyzer word data. */
export function createWordReviewQuestion(input: {
  kana: string
  kanji?: string
  meaning?: string
  romaji?: string
}): WordQuestion | null {
  const kana = input.kana.trim()
  if (!kana || !isKana(kana)) return null
  const customRomaji = input.romaji?.trim().toLowerCase()
  const romaji = customRomaji || toRomaji(kana).trim().toLowerCase()
  if (!romaji) return null
  const type: "hiragana" | "katakana" = isKatakana(kana) ? "katakana" : "hiragana"
  const kanji = input.kanji && KANJI_RE.test(input.kanji) ? input.kanji.trim() : undefined
  const meaning = input.meaning?.trim() || undefined
  return {
    word: {
      kana,
      romaji,
      type,
      groups: [],
      ...(kanji ? { kanji } : {}),
      ...(meaning ? { meaning, meaningLang: "en" as const } : {}),
    },
    options: null,
  }
}

/** Build a playable KanjiEntry from Text Analyzer kanji data. */
export function createKanjiReviewEntry(input: {
  char: string
  meanings?: string[]
  onyomi?: string[]
  kunyomi?: string[]
  jlpt?: string
}): KanjiEntry | null {
  const char = input.char.trim()
  if (!char) return null
  const cleanReading = (list?: string[]) =>
    list?.map((r) => r.replace(/[.-]/g, "").trim()).find((r) => r.length > 0)
  const onyomi = cleanReading(input.onyomi)
  const reading = cleanReading(input.kunyomi) ?? (onyomi ? toHiragana(onyomi) : undefined)
  const meaning_en = input.meanings?.slice(0, 3).join(", ").trim() || undefined
  const jlpt = input.jlpt ? `jlpt-${input.jlpt.toLowerCase()}` : undefined
  return {
    char,
    ...(meaning_en ? { meaning_en } : {}),
    ...(reading ? { reading } : {}),
    ...(jlpt ? { jlpt } : {}),
  }
}
