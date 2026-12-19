import { GLYPH_PAIRS } from './glyph-map'

const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u
let glyphs: Map<string, string> | undefined

/**
 * Swaps the Chinese-only glyphs some lyric sites use for the kanji Japanese writes (步いて → 歩いて),
 * which the tokenizer would otherwise not recognise. Text without kana is taken as not Japanese and kept.
 */
export function japaneseGlyphs(text: string): string {
  if (!KANA.test(text)) return text
  if (!glyphs) {
    const chars = [...GLYPH_PAIRS]
    glyphs = new Map()
    for (let i = 0; i < chars.length; i += 2) glyphs.set(chars[i]!, chars[i + 1]!)
  }
  return text.replace(/\p{Script=Han}/gu, (c) => glyphs!.get(c) ?? c)
}
