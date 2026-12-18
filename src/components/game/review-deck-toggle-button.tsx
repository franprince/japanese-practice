"use client"

import { Bookmark } from "lucide-react"
import { cn } from "@/lib/core"
import type { TranslationKey } from "@/lib/i18n"

interface ReviewDeckToggleButtonProps {
  active: boolean
  onToggle: () => void
  t: (key: TranslationKey) => string
}

export function ReviewDeckToggleButton({ active, onToggle, t }: ReviewDeckToggleButtonProps) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onToggle}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition",
        active
          ? "border-primary bg-primary-soft text-primary-soft-foreground hover:bg-primary-soft"
          : "border-border bg-card/80 text-foreground hover:bg-secondary",
      )}
    >
      <Bookmark className={cn("size-3.5", active && "fill-current")} aria-hidden="true" />
      <span>{t(active ? "reviewDeck.removeFromReview" : "reviewDeck.saveToReview")}</span>
    </button>
  )
}
