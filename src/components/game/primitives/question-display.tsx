"use client"
import type { ReactNode } from "react"
import { cn } from "@/lib/core"
interface QuestionDisplayProps {
  value: string
  prompt?: string
  icon?: ReactNode
  lang?: "ja" | "en" | "es"
  className?: string
  loading?: boolean
  loadingLabel?: string
  skeletonVariant?: "squares" | "text"
  skeletonCount?: number
}

/** Short Japanese prompts are written one character per practice square (genkō yōshi); everything else stays plain text. */
export function QuestionDisplay({
  value,
  prompt,
  lang,
  className,
  loading = false,
  loadingLabel = "Loading...",
  skeletonVariant,
  skeletonCount,
}: QuestionDisplayProps) {
  const chars = Array.from(value)
  const squares = lang === "ja" && chars.length > 0 && chars.length <= 6 && !/\s/.test(value)
  const useSquareSkeleton = (skeletonVariant ?? (lang === "ja" ? "squares" : "text")) === "squares"
  const count = skeletonCount ?? 1

  return <div className={cn("mb-3 space-y-1.5 text-center sm:mb-4 sm:space-y-2", className)}>
    {prompt && <p className="text-xs text-muted-foreground notebook-kicker sm:text-sm">{prompt}</p>}
    {loading
      ? useSquareSkeleton
        ? <div
          data-testid="question-display-skeleton"
          aria-busy="true"
          className="question-cells flex min-h-20 items-center justify-center py-1 sm:min-h-[6.75rem] sm:py-1.5"
        >
          <span role="status" className="sr-only">{loadingLabel}</span>
          {Array.from({ length: count }, (_, index) => (
            <span
              key={index}
              aria-hidden="true"
              className={cn(
                "genko-cell flex items-center justify-center",
                index > 0 && "-ml-0.5",
                count > 4 ? "size-14 sm:size-20" : "size-18 sm:size-24",
              )}
            >
              <span className="size-9 rounded-md bg-muted motion-safe:animate-pulse sm:size-12" />
            </span>
          ))}
        </div>
        : <div
          data-testid="question-display-skeleton"
          aria-busy="true"
          className="flex min-h-20 items-center justify-center py-1 sm:min-h-[6.75rem] sm:py-1.5"
        >
          <span role="status" className="sr-only">{loadingLabel}</span>
          <span aria-hidden="true" className="h-11 w-40 rounded-lg bg-muted motion-safe:animate-pulse sm:h-14 sm:w-52" />
        </div>
      : squares
        ? <div lang={lang} data-testid="question-display" className="question-cells flex min-h-20 items-center justify-center py-1 font-hand font-semibold sm:min-h-[6.75rem] sm:py-1.5">
          {chars.map((char, index) => <span key={index} className={cn("genko-cell flex items-center justify-center", index > 0 && "-ml-0.5", chars.length > 4 ? "size-14 text-3xl sm:size-20 sm:text-5xl" : "size-18 text-4xl sm:size-24 sm:text-6xl")}>{char}</span>)}
        </div>
        : <div lang={lang} data-testid="question-display" className={cn("flex min-h-20 items-center justify-center break-words py-1 font-hand font-medium leading-tight [overflow-wrap:anywhere] sm:min-h-[6.75rem] sm:py-1.5", value.length > 8 ? "text-3xl sm:text-4xl" : value.length > 4 ? "text-4xl sm:text-5xl" : "text-5xl sm:text-6xl")}>{value}</div>}
  </div>
}
