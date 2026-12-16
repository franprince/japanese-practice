import { cn } from "@/lib/core"
import { useI18n } from "@/lib/i18n"
interface StatsDisplayProps { score: number; streak: number; bestStreak: number; remainingLabel?: string | null }
const kanjiLabels = { score: "得点", streak: "連続", best: "最高" } as const
export function StatsDisplay({ score, streak, bestStreak, remainingLabel }: StatsDisplayProps) {
  const { t, lang } = useI18n()
  return <div data-testid="stats-display" className="stats-display text-muted-foreground">
    {remainingLabel && <span className="sr-only">{remainingLabel}</span>}
    <div className="flex items-center justify-between gap-3 text-xs sm:gap-5">
      {([["score", score], ["streak", streak], ["best", bestStreak]] as const).map(([label, value]) => <div key={label} className={cn("stat-box inline-flex items-baseline gap-1.5", label === "streak" && "stat-box--accent text-primary")}>
        <span className={label === "streak" ? "font-semibold" : "font-medium"}>{lang !== "ja" && <span lang="ja" aria-hidden="true" className="notebook-only mr-1">{kanjiLabels[label]} ·</span>}{t(label)}</span>
        <span className={cn("stat-value font-bold tabular-nums", label === "streak" ? "text-primary" : "text-foreground")}>{value}</span>
      </div>)}
    </div>
  </div>
}
