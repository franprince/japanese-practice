"use client"
import { DateGameCard } from "@/components/dates/date-game-card"
import { DateModeSelector } from "@/components/dates/date-mode-selector"
import { PracticePageShell } from "@/components/game/practice-page-shell"
import type { DateQuestion } from "@/lib/japanese/dates"

export default function Page() {
  return <PracticePageShell<"dates", DateQuestion>
    kind="dates"
    kicker="日付の練習"
    titleKey="datesTitle"
    subtitleKey="datesSubtitle"
    formatConfiguration={(settings, t) => t(settings.mode === "week_days" ? "weekDays" : settings.mode === "months" ? "monthsOnly" : "fullDates")}
    renderSubjectSettings={(draft, update) => <DateModeSelector mode={draft.mode} onModeChange={mode => update({ mode })} />}
    renderGameCard={(sessionProps, settings) => <DateGameCard {...sessionProps} mode={settings.mode} />}
  />
}
