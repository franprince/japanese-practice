"use client"
import type { ReactNode } from "react"
import { cn } from "@/lib/core"
interface QuestionDisplayProps { value: string; prompt?: string; icon?: ReactNode; lang?: "ja" | "en" | "es"; className?: string }
/** Short Japanese prompts are written one character per practice square (genkō yōshi); everything else stays plain text. */
export function QuestionDisplay({ value, prompt, lang, className }: QuestionDisplayProps) {
  const chars = Array.from(value)
  const squares = lang === "ja" && chars.length > 0 && chars.length <= 6 && !/\s/.test(value)
  return <div className={cn("mb-3 space-y-1.5 text-center sm:mb-4 sm:space-y-2", className)}>
    {prompt && <p className="text-xs text-muted-foreground notebook-kicker sm:text-sm">{prompt}</p>}
    {squares
      ? <div lang={lang} data-testid="question-display" className="question-cells flex justify-center py-1 font-hand font-semibold sm:py-1.5">
        {chars.map((char, index) => <span key={index} className={cn("genko-cell flex items-center justify-center", index > 0 && "-ml-0.5", chars.length > 4 ? "size-14 text-3xl sm:size-20 sm:text-5xl" : "size-18 text-4xl sm:size-24 sm:text-6xl")}>{char}</span>)}
      </div>
      : <div lang={lang} data-testid="question-display" className={cn("break-words py-1 font-hand font-medium leading-tight [overflow-wrap:anywhere]", value.length > 8 ? "text-3xl sm:text-4xl" : value.length > 4 ? "text-4xl sm:text-5xl" : "text-5xl sm:text-6xl")}>{value}</div>}
  </div>
}
