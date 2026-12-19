"use client"

import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { useI18n } from "@/lib/i18n"
import { useReviewDeckCounts } from "@/hooks/use-review-deck"

export type StudyBridgeSource = "words" | "kanji"

export function StudyBridgeBar({ fromModule }: { fromModule?: StudyBridgeSource }) {
  const { t } = useI18n()
  const { wordsCount, kanjiCount, totalCount } = useReviewDeckCounts()

  if (!fromModule && totalCount === 0) return null

  return (
    <section
      aria-label={t("reviewDeck.summary", { count: totalCount })}
      data-testid="study-bridge-bar"
      className="ink-card flex flex-wrap items-center justify-between gap-3 px-5 py-2.5"
    >
      <div className="flex items-center">
        {fromModule && (
          <Link
            href={`/${fromModule}`}
            className="inline-flex min-h-8 items-center gap-1.5 text-xs font-medium text-muted-foreground transition hover:text-foreground"
          >
            <ArrowLeft className="size-3.5 shrink-0" aria-hidden="true" />
            <span>
              {fromModule === "words"
                ? t("studyBridge.backToWords")
                : t("studyBridge.backToKanji")}
            </span>
          </Link>
        )}
      </div>

      {totalCount > 0 && (
        <div className="ml-auto flex flex-wrap items-center gap-2.5">
          <span className="text-xs font-medium text-muted-foreground">
            {t("reviewDeck.summary", { count: totalCount })}
          </span>
          {wordsCount > 0 && (
            <Link
              href="/words?review=1"
              className="inline-flex min-h-8 items-center rounded-lg border border-primary bg-primary-soft px-3 py-1.5 text-xs font-semibold text-primary-soft-foreground transition hover:bg-primary-soft"
            >
              {t("reviewDeck.practiceWords", { count: wordsCount })}
            </Link>
          )}
          {kanjiCount > 0 && (
            <Link
              href="/kanji?review=1"
              className={`inline-flex min-h-8 items-center rounded-lg border px-3 py-1.5 text-xs transition ${
                wordsCount === 0
                  ? "border-primary bg-primary-soft font-semibold text-primary-soft-foreground hover:bg-primary-soft"
                  : "border-border bg-card font-medium text-foreground hover:bg-secondary"
              }`}
            >
              {t("reviewDeck.practiceKanji", { count: kanjiCount })}
            </Link>
          )}
        </div>
      )}
    </section>
  )
}
