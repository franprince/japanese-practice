"use client"

import { KanjiGameCard } from "@/components/kanji/kanji-game-card"
import { KanjiDifficultySelector } from "@/components/kanji/kanji-difficulty-selector"
import { PracticePageShell } from "@/components/game/practice-page-shell"
import type { InitialKanjiQuestion } from "@/hooks/use-kanji-game"
import type { KanjiEntry } from "@/lib/japanese/kanji"

export function KanjiPracticeClient({ initialEasyQuestion }: { initialEasyQuestion?: InitialKanjiQuestion }) {
  return <PracticePageShell<"kanji", KanjiEntry>
    kind="kanji"
    kicker="漢字の練習"
    titleKey="kanjiTitle"
    subtitleKey="kanjiSubtitle"
    reviewDeck="kanji"
    formatConfiguration={(settings, t) => `${t(settings.difficulty)} · ${settings.difficulty === "easy" ? "N5" : settings.difficulty === "medium" ? "N5–N3" : "N5–N1"}`}
    renderSubjectSettings={(draft, update) => <KanjiDifficultySelector difficulty={draft.difficulty} onDifficultyChange={difficulty => update({ difficulty })} />}
    renderGameCard={(sessionProps, settings) => <KanjiGameCard {...sessionProps} difficulty={settings.difficulty} initialEasyQuestion={initialEasyQuestion} />}
  />
}
