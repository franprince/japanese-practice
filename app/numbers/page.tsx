"use client"
import { NumberGameCard } from "@/components/numbers/number-game-card"
import { DifficultySelector } from "@/components/numbers/difficulty-selector"
import { PracticePageShell } from "@/components/game/practice-page-shell"
import { LangText } from "@/components/ui/lang-text"
import type { TranslationKey } from "@/lib/i18n"
import { difficultyRanges } from "@/lib/japanese/numbers"

function renderModeLabel(mode: "arabicToKanji" | "kanjiToArabic", t: (key: TranslationKey) => string) {
  const label = t(mode === "arabicToKanji" ? "numbersModeArabicToKanji" : "numbersModeKanjiToArabic")
  const [before, after] = label.split("漢")
  if (after === undefined) return label
  return <>{before}<LangText lang="ja">漢</LangText>{after}</>
}

export default function Page() {
  return <PracticePageShell<"numbers", number>
    kind="numbers"
    kicker="数字の練習"
    titleKey="numbersTitle"
    subtitleKey="numbersSubtitle"
    formatConfiguration={(settings, t) => <span>
      {`${t(settings.difficulty)} (${difficultyRanges[settings.difficulty].label}) · `}
      {renderModeLabel(settings.mode, t)}
    </span>}
    renderSubjectSettings={(draft, update, t) => <>
      <DifficultySelector difficulty={draft.difficulty} onDifficultyChange={difficulty => update({ difficulty })} />
      <div className="grid grid-cols-2 gap-2" role="group" aria-label={t("modeLabel")}>
        {(["arabicToKanji", "kanjiToArabic"] as const).map(mode => <button
          key={mode}
          type="button"
          aria-pressed={draft.mode === mode}
          onClick={() => update({ mode })}
          className={`min-h-11 rounded-xl border p-3 text-sm font-medium transition-colors ${draft.mode === mode ? "bg-primary text-primary-foreground border-primary" : "bg-secondary border-border hover:border-primary/30 text-muted-foreground hover:text-foreground"}`}
        >{renderModeLabel(mode, t)}</button>)}
      </div>
    </>}
    renderGameCard={(sessionProps, settings) => <NumberGameCard {...sessionProps} difficulty={settings.difficulty} mode={settings.mode} />}
  />
}
