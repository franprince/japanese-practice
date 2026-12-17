import type { TranslationKey } from "@/lib/i18n"
import type { GameMode, WordsGameType } from "@/types/game"

export function getWordsSubtitleKey(mode: GameMode, gameType: WordsGameType): TranslationKey {
  if (gameType === "guess") return "tipGuess"
  if (mode === "custom") return "tip"
  return "tipTyping"
}
