"use client"
import { useEffect, useRef } from "react"
import { Button } from "@/components/ui/button"
import { IncorrectCharsTable } from "./incorrect-chars-table"
import { useI18n } from "@/lib/i18n"
import { useAnnounce } from "@/components/ui/live-region"
interface SessionSummaryCardProps {
  title: string
  targetLabel: string
  accuracyLabel: string
  targetCount: number
  accuracy: number
  onRestart: () => void
  onSwitchToInfinite: () => void
  restartLabel: string
  switchLabel: string
  missedCount?: number
  onReview?: () => void
  incorrectChars?: Map<string, { count: number; romaji: string }>
  incorrectCharsLabel?: string
  tableCharacterLabel?: string
  tableErrorsLabel?: string
}
export function SessionSummaryCard({
  title,
  targetLabel,
  accuracyLabel,
  targetCount,
  accuracy,
  onRestart,
  onSwitchToInfinite,
  restartLabel,
  switchLabel,
  missedCount = 0,
  onReview,
  incorrectChars,
  incorrectCharsLabel,
  tableCharacterLabel,
  tableErrorsLabel,
}: SessionSummaryCardProps) {
  const { t } = useI18n()
  const announce = useAnnounce()
  const summaryAnnouncement = `${title}. ${targetCount} ${targetLabel} · ${accuracy}% ${accuracyLabel}`
  useEffect(() => { announce(summaryAnnouncement) }, [announce, summaryAnnouncement])
  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    headingRef.current?.focus()
  }, [])
  return <section className="ink-card relative space-y-4 p-5" aria-label={title}>
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <h2 ref={headingRef} tabIndex={-1} className="inline-block max-w-full font-hand text-2xl font-semibold rounded-sm">{title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {targetCount} {targetLabel} · <span><span className="font-hand text-xl font-semibold text-primary">{accuracy}%</span> {accuracyLabel}</span>
        </p>
      </div>
      <span lang="ja" aria-hidden="true" className="hanko notebook-only shrink-0 size-20 text-4xl">完</span>
    </div>
    {missedCount > 0 && <p className="text-sm">{t("practice.missedCount").replace("{count}", String(missedCount))}</p>}
    {incorrectChars && incorrectChars.size > 0 && <details className="text-sm"><summary className="min-h-11 py-3">{incorrectCharsLabel || t("practice.reviewDetails")}</summary>
      <IncorrectCharsTable incorrectChars={incorrectChars} tableCharacterLabel={tableCharacterLabel || t("tableCharacter")} tableErrorsLabel={tableErrorsLabel || t("tableErrors")} regionLabel={incorrectCharsLabel || t("incorrectChars")} maxItems={10} />
    </details>}
    <div className="flex flex-wrap gap-3">
      {missedCount > 0 && onReview && <Button className="min-h-11" onClick={onReview}>{t("practice.review")}</Button>}
      <Button className="min-h-11" variant={missedCount ? "outline" : "default"} onClick={onRestart}>{restartLabel}</Button>
      <Button className="min-h-11" variant="ghost" onClick={onSwitchToInfinite}>{switchLabel}</Button>
    </div>
  </section>
}
