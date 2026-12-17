const JAPANESE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u
const JAPANESE_CHAR = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々〆ヶー]/gu
const NON_WHITESPACE = /\S/gu
const MIN_JAPANESE_RATIO = 0.15

export function hasEnoughJapanese(text: string): boolean {
  if (!JAPANESE.test(text)) return false
  const nonWhitespace = text.match(NON_WHITESPACE)?.length ?? 0
  if (nonWhitespace === 0) return false
  const japanese = text.match(JAPANESE_CHAR)?.length ?? 0
  return japanese / nonWhitespace >= MIN_JAPANESE_RATIO
}
