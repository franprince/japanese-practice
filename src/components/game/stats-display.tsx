import { cn } from "@/lib/core"
import { useI18n } from "@/lib/i18n"
interface StatsDisplayProps { score: number; streak: number; bestStreak: number; remainingLabel?: string | null }
export function StatsDisplay({ score, streak, bestStreak, remainingLabel }: StatsDisplayProps) {
  const { t } = useI18n()
  return <div data-testid="stats-display" className="stats-display text-muted-foreground">
    {remainingLabel && <span className="sr-only">{remainingLabel}</span>}
    <div className="flex items-center justify-between gap-3 text-xs sm:gap-5">
      {([["score", score], ["streak", streak], ["best", bestStreak]] as const).map(([label, value]) => <div key={label} className={cn("stat-box inline-flex items-baseline gap-1.5", label === "streak" && "stat-box--accent text-primary")}>
        <span className={label === "streak" ? "font-semibold" : "font-medium"}>{t(label)}</span>
        <span className={cn("stat-value font-bold tabular-nums", label === "streak" ? "text-primary" : "text-foreground")}>{value}</span>
      </div>)}
    </div>
  </div>
}
