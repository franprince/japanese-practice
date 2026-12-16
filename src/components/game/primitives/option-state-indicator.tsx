"use client"

import { Check, X } from "lucide-react"
import { cn } from "@/lib/core"
import type { TranslationKey } from "@/lib/i18n"

export type OptionResultState = "correct" | "wrong"

interface OptionStateIndicatorProps {
  state: OptionResultState
  t: (key: TranslationKey) => string
  className?: string
}

export function OptionStateIndicator({ state, t, className }: OptionStateIndicatorProps) {
  const isCorrect = state === "correct"

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center",
        isCorrect ? "text-success" : "text-destructive",
        className
      )}
    >
      {isCorrect ? (
        <Check className="size-4 shrink-0" aria-hidden="true" />
      ) : (
        <X className="size-4 shrink-0" aria-hidden="true" />
      )}
      <span className="sr-only">
        {" "}
        {isCorrect ? t("correct") : t("incorrect")}
      </span>
    </span>
  )
}
