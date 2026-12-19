"use client"

import dynamic from "next/dynamic"
import { useState } from "react"
import Link from "next/link"
import { Bookmark } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useHydrated } from "@/hooks/use-hydrated"
import { useReviewDeckCounts } from "@/hooks/use-review-deck"
import { useI18n } from "@/lib/i18n"
import type { ReviewDeckKind } from "@/lib/review-deck"

const ReviewDeckManagerDialog = dynamic(
  () => import("./review-deck-manager-dialog").then((m) => m.ReviewDeckManagerDialog),
  { ssr: false },
)
const preloadReviewDeckManagerDialog = () => { import("./review-deck-manager-dialog").catch(() => {}) }

export function HomeReviewDeckCard({ onStartReview }: { onStartReview?: (kind: ReviewDeckKind) => void }) {
  const { t } = useI18n()
  const hydrated = useHydrated()
  const { wordsCount, kanjiCount, totalCount } = useReviewDeckCounts()
  const [managerOpen, setManagerOpen] = useState(false)

  if (!hydrated || (totalCount === 0 && !managerOpen)) return null

  return (
    <>
      {totalCount > 0 && (
        <section
          aria-labelledby="home-review-deck-heading"
          data-testid="home-review-deck-card"
          className="ink-card mt-3.5 flex flex-col justify-between gap-3.5 px-4 py-3.5 sm:flex-row sm:items-center sm:px-5 sm:py-3.5"
        >
          <div className="flex min-w-0 items-center gap-3.5">
            <span
              aria-hidden="true"
              className="genko-cell flex size-11 shrink-0 items-center justify-center text-primary"
            >
              <Bookmark className="size-5 fill-primary/15" />
            </span>
            <div className="min-w-0">
              <h2
                id="home-review-deck-heading"
                className="text-sm font-bold leading-snug sm:text-base"
              >
                {t("reviewDeck.homeTitle")}
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
                {t(totalCount === 1 ? "reviewDeck.homeSubtitleOne" : "reviewDeck.homeSubtitle", { count: totalCount })}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {wordsCount > 0 && (
              <Button
                asChild
                variant="outline"
                size="sm"
                className="min-h-9 border-primary bg-primary-soft text-xs font-semibold text-primary-soft-foreground hover:bg-primary-soft hover:text-primary-soft-foreground"
              >
                <Link href="/words?review=1">
                  {t("reviewDeck.practiceWords", { count: wordsCount })}
                </Link>
              </Button>
            )}
            {kanjiCount > 0 && (
              <Button
                asChild
                variant="outline"
                size="sm"
                className={
                  wordsCount === 0
                    ? "min-h-9 border-primary bg-primary-soft text-xs font-semibold text-primary-soft-foreground hover:bg-primary-soft hover:text-primary-soft-foreground"
                    : "min-h-9 text-xs font-semibold"
                }
              >
                <Link href="/kanji?review=1">
                  {t("reviewDeck.practiceKanji", { count: kanjiCount })}
                </Link>
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-9 text-xs font-semibold"
              onClick={() => setManagerOpen(true)}
              onPointerEnter={preloadReviewDeckManagerDialog}
              onPointerDown={preloadReviewDeckManagerDialog}
              onFocus={preloadReviewDeckManagerDialog}
            >
              {t("reviewDeck.manage")}
            </Button>
          </div>
        </section>
      )}

      {managerOpen && (
        <ReviewDeckManagerDialog
          open={managerOpen}
          onOpenChange={setManagerOpen}
          onStartReview={onStartReview}
        />
      )}
    </>
  )
}
