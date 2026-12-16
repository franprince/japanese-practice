"use client"
import Link from "next/link"
import { ArrowUpRight } from "lucide-react"
import { LangText } from "@/components/ui/lang-text"
import type { Language } from "@/lib/i18n"

interface GameSelectorCardProps {
  title: string
  description: string
  href: string
  icon: string
  index: number
  examplePrompt: string
  exampleAnswer: string
  examplePromptLang?: Language
  exampleAnswerLang?: Language
}

export function GameSelectorCard({
  title,
  description,
  href,
  icon,
  index,
  examplePrompt,
  exampleAnswer,
  examplePromptLang,
  exampleAnswerLang,
}: GameSelectorCardProps) {
  return <Link href={href} data-testid="game-selector" className="ink-card group flex flex-col gap-3.5 p-4 transition-transform hover:-translate-y-0.5 focus-visible:outline-offset-4 sm:p-5">
    <div className="flex items-start justify-between">
      <span lang="ja" aria-hidden="true" className="genko-cell font-hand flex size-12 items-center justify-center text-[26px] font-semibold">{icon}</span>
      <span aria-hidden="true" className="flex items-center gap-1 font-mono text-xs text-muted-foreground">{String(index).padStart(2, "0")}<ArrowUpRight className="size-4 text-primary opacity-0 transition-opacity group-hover:opacity-100" /></span>
    </div>
    <div className="flex grow flex-col gap-1"><h3 className="font-hand text-lg font-bold leading-snug transition-colors group-hover:text-primary">{title}</h3><p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">{description}</p></div>
    <p className="flex flex-wrap items-center gap-x-2 border-t border-dashed border-foreground/20 pt-2.5 font-mono text-xs sm:text-sm">
      <LangText lang={examplePromptLang}>{examplePrompt}</LangText><span aria-hidden="true" className="text-muted-foreground">→</span><LangText lang={exampleAnswerLang} className="text-primary">{exampleAnswer}</LangText>
    </p>
  </Link>
}
