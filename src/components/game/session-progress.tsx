"use client"
import { useI18n } from "@/lib/i18n"
import type { PlayMode, SessionOutcome } from "@/lib/core/game-session"
import type { ReviewSessionSource } from "@/hooks/use-mistake-review"

export interface SessionProgressProps {
  answeredCount: number
  targetCount: number
  playMode: PlayMode
  sessionComplete: boolean
  reviewing?: boolean
  reviewSource?: ReviewSessionSource
  outcomes?: SessionOutcome[]
}

export function SessionProgress({ answeredCount, targetCount, playMode, sessionComplete, reviewing, reviewSource, outcomes = [] }: SessionProgressProps) {
  const { t } = useI18n()
  const label = playMode === "infinite" || sessionComplete
    ? t("practice.completedProgress").replace("{count}", String(answeredCount))
    : t("practice.questionProgress").replace("{current}", String(answeredCount)).replace("{total}", String(targetCount))
  return <div data-testid="session-progress" className="session-progress flex items-center gap-3">
    <span className="whitespace-nowrap text-xs font-bold text-foreground">{label}</span>
    {reviewing && (
      <span className="whitespace-nowrap text-xs font-medium text-primary">
        {t(reviewSource === "deck" ? "reviewDeck.reviewingDeck" : "practice.reviewing")}
      </span>
    )}
    {playMode === "session" ? (
      <progress
        className="session-progress-bar block h-1.5 min-w-12 flex-1 overflow-hidden rounded-full"
        max={targetCount}
        value={Math.min(answeredCount, targetCount)}
        aria-label={t("practice.progressSummary", {
          progress: label,
          correct: outcomes.filter(value => value === "correct").length,
          incorrect: outcomes.filter(value => value === "incorrect").length,
          skipped: outcomes.filter(value => value === "skipped").length,
        })}
      />
    ) : !reviewing && (
      <span className="ml-auto whitespace-nowrap text-xs text-muted-foreground">{t("playModeInfinite")}</span>
    )}
  </div>
}
