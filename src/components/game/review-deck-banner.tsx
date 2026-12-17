"use client"

import { Bookmark, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/lib/i18n"

interface ReviewDeckBannerProps {
  count: number
  reviewing: boolean
  onStartReview: () => void
  onExitReview: () => void
}

export function ReviewDeckBanner({
  count,
  reviewing,
  onStartReview,
  onExitReview,
}: ReviewDeckBannerProps) {
  const { t } = useI18n()

  if (!reviewing && count === 0) return null

  return (
    <div
      data-testid="review-deck-banner"
      className="ink-card flex w-full flex-wrap items-center justify-between gap-2.5 px-4 py-2.5"
    >
      <div className="flex items-center gap-2 text-xs sm:text-sm">
        <Bookmark
          aria-hidden="true"
          className="size-4 shrink-0 text-primary fill-primary/15"
        />
        <span className="font-medium text-foreground">
          {reviewing
            ? t("reviewDeck.reviewingBanner")
            : t("reviewDeck.bannerCount", { count })}
        </span>
      </div>
      {reviewing ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-9 gap-1.5 text-xs"
          onClick={onExitReview}
        >
          <RotateCcw className="size-3.5" aria-hidden="true" />
          {t("reviewDeck.exitReview")}
        </Button>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-9 border-primary/35 bg-primary/10 text-xs font-semibold text-primary hover:bg-primary/15 hover:text-primary"
          onClick={onStartReview}
        >
          {t("reviewDeck.startReview")}
        </Button>
      )}
    </div>
  )
}
