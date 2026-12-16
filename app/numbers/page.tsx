"use client"
import { NumberGameCard } from "@/components/numbers/number-game-card"
import { DifficultySelector } from "@/components/numbers/difficulty-selector"
import { PracticePageShell } from "@/components/game/practice-page-shell"
import { difficultyRanges } from "@/lib/japanese/numbers"

export default function Page() {
  return <PracticePageShell<"numbers", number>
    kind="numbers"
    kicker="数字の練習"
    titleKey="numbersTitle"
    subtitleKey="numbersSubtitle"
    formatConfiguration={(settings, t) => `${t(settings.difficulty)} (${difficultyRanges[settings.difficulty].label}) · ${t(settings.mode === "arabicToKanji" ? "numbersModeArabicToKanji" : "numbersModeKanjiToArabic")}`}
    renderSubjectSettings={(draft, update, t) => <>
      <DifficultySelector difficulty={draft.difficulty} onDifficultyChange={difficulty => update({ difficulty })} />
      <div className="grid grid-cols-2 gap-2" role="group" aria-label={t("modeLabel")}>
        {(["arabicToKanji", "kanjiToArabic"] as const).map(mode => <button
          key={mode}
          aria-pressed={draft.mode === mode}
          onClick={() => update({ mode })}
          className={`min-h-11 rounded-xl border p-3 text-sm ${draft.mode === mode ? "bg-primary text-primary-foreground" : "bg-secondary"}`}
        >{t(mode === "arabicToKanji" ? "numbersModeArabicToKanji" : "numbersModeKanjiToArabic")}</button>)}
      </div>
    </>}
    renderGameCard={(sessionProps, settings) => <NumberGameCard {...sessionProps} difficulty={settings.difficulty} mode={settings.mode} />}
  />
}
