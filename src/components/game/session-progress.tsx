"use client"
import { useI18n } from "@/lib/i18n"
import type { PlayMode, SessionOutcome } from "@/lib/core/game-session"

export interface SessionProgressProps {
  answeredCount: number
  targetCount: number
  playMode: PlayMode
  sessionComplete: boolean
  reviewing?: boolean
  outcomes?: SessionOutcome[]
}

export function SessionProgress({ answeredCount, targetCount, playMode, sessionComplete, reviewing, outcomes = [] }: SessionProgressProps) {
  const { t } = useI18n()
  const label = playMode === "infinite" || sessionComplete
    ? t("practice.completedProgress").replace("{count}", String(answeredCount))
    : t("practice.questionProgress").replace("{current}", String(answeredCount)).replace("{total}", String(targetCount))
  const correctCount = outcomes.filter((outcome) => outcome === "correct").length
  const incorrectCount = outcomes.filter((outcome) => outcome === "incorrect").length
  const skippedCount = outcomes.filter((outcome) => outcome === "skipped").length
  const summaryLabel = t("practice.progressSummary")
    .replace("{progress}", label)
    .replace("{correct}", String(correctCount))
    .replace("{incorrect}", String(incorrectCount))
    .replace("{skipped}", String(skippedCount))
  return <div data-testid="session-progress" className="session-progress flex items-center gap-3">
    <span className="whitespace-nowrap text-xs font-bold text-foreground">{label}</span>
    {reviewing && <span className="whitespace-nowrap text-xs font-medium text-primary">{t("practice.reviewing")}</span>}
    {playMode === "session" ? (
      <progress
        className="session-progress-bar block h-1.5 min-w-12 flex-1 overflow-hidden rounded-full"
        max={targetCount}
        value={Math.min(answeredCount, targetCount)}
        aria-label={summaryLabel}
      />
    ) : !reviewing && (
      <span className="ml-auto whitespace-nowrap text-xs text-muted-foreground">{t("playModeInfinite")}</span>
    )}
  </div>
}
