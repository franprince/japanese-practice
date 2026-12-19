"use client"

import { memo, useEffect, useId, useRef, useState } from "react"
import { Bookmark, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useAnnounce } from "@/components/ui/live-region"
import { useI18n } from "@/lib/i18n"

interface ReviewDeckBannerProps {
  count: number
  reviewing: boolean
  /** Starting a review would discard answers in the current session, so it asks first. */
  inProgress: boolean
  onStartReview: () => void
  onExitReview: () => void
  onManage?: () => void
  onPreload?: () => void
}

export const ReviewDeckBanner = memo(function ReviewDeckBanner({
  count,
  reviewing,
  inProgress,
  onStartReview,
  onExitReview,
  onManage,
  onPreload,
}: ReviewDeckBannerProps) {
  const { t } = useI18n()
  const announce = useAnnounce()
  const confirmId = useId()
  const [confirmRequested, setConfirmRequested] = useState(false)
  const startButtonRef = useRef<HTMLButtonElement | null>(null)
  const focusFrameRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (focusFrameRef.current !== null) {
        cancelAnimationFrame(focusFrameRef.current)
      }
    }
  }, [])

  if (confirmRequested && !inProgress) setConfirmRequested(false)
  const confirming = confirmRequested && inProgress

  if (!reviewing && count === 0) return null

  const start = () => {
    if (inProgress && !confirming) {
      setConfirmRequested(true)
      announce(t("reviewDeck.confirmStart"))
      return
    }
    setConfirmRequested(false)
    onStartReview()
  }

  const cancelConfirm = () => {
    setConfirmRequested(false)
    if (focusFrameRef.current !== null) {
      cancelAnimationFrame(focusFrameRef.current)
    }
    focusFrameRef.current = requestAnimationFrame(() => {
      focusFrameRef.current = null
      const button = startButtonRef.current
      if (button && button.isConnected && !button.disabled) {
        button.focus()
      }
    })
  }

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
            : t(count === 1 ? "reviewDeck.bannerCountOne" : "reviewDeck.bannerCount", { count })}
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
        <div className="flex flex-wrap items-center gap-2">
          {confirming && (
            <span id={confirmId} className="text-xs text-muted-foreground">
              {t("reviewDeck.confirmStart")}
            </span>
          )}
          {onManage && !confirming && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-9 text-xs font-semibold"
              onClick={onManage}
              onPointerEnter={onPreload}
              onPointerDown={onPreload}
              onFocus={onPreload}
            >
              {t("reviewDeck.manage")}
            </Button>
          )}
          <Button
            ref={startButtonRef}
            type="button"
            variant="outline"
            size="sm"
            aria-describedby={confirming ? confirmId : undefined}
            className="min-h-9 border-primary bg-primary-soft text-xs font-semibold text-primary-soft-foreground hover:bg-primary-soft hover:text-primary-soft-foreground"
            onClick={start}
          >
            {t(confirming ? "reviewDeck.confirmStartAction" : "reviewDeck.startReview")}
          </Button>
          {confirming && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="min-h-9 text-xs"
              onClick={cancelConfirm}
            >
              {t("common.cancel")}
            </Button>
          )}
        </div>
      )}
    </div>
  )
})
