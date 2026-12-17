"use client"

import { useEffect, useState, type Ref } from "react"
import { Info } from "lucide-react"

import { cn } from "@/lib/core"
import { LangText } from "@/components/ui/lang-text"
import { kanaToRomaji } from "@/lib/japanese/words"
import { getKanaRomajiMap } from "@/lib/japanese/shared"
import type { KanjiEntry, KanjiDifficulty } from "@/lib/japanese/kanji"
import { useI18n, type Language } from "@/lib/i18n"
import { OptionStateIndicator } from "@/components/game/primitives"


let romajiMapPromise: Promise<void> | null = null

interface KanjiOptionCardProps {
  kanji: KanjiEntry
  difficulty: KanjiDifficulty
  language: Language
  isSelected: boolean
  isCorrect: boolean | null
  isRevealed: boolean
  onClick: () => void
  disabled: boolean
  ref?: Ref<HTMLButtonElement>
}

export function KanjiOptionCard({
  kanji,
  difficulty,
  language,
  isSelected,
  isCorrect,
  isRevealed,
  onClick,
  disabled,
  ref,
}: KanjiOptionCardProps) {
  const { t } = useI18n()
  const showMeaning = difficulty === "easy" || difficulty === "medium"
  const showReading = difficulty === "easy"
  const hasSpanishMeaning = language === "es" && Boolean(kanji.meaning_es)
  const meaning = hasSpanishMeaning ? kanji.meaning_es : kanji.meaning_en
  const usedEnglishMeaning = language === "es" && !kanji.meaning_es && Boolean(kanji.meaning_en)
  const meaningLang: Language | undefined =
    !hasSpanishMeaning && language !== "en" && Boolean(kanji.meaning_en) ? "en" : undefined

  const [romajiReading, setRomajiReading] = useState(kanji.reading || "—")

  useEffect(() => {
    if (!kanji.reading) return

    
    if (!romajiMapPromise) {
      romajiMapPromise = getKanaRomajiMap().then(() => { })
    }

    romajiMapPromise.then(() => {
      setRomajiReading(kanaToRomaji(kanji.reading!))
    })
  }, [kanji.reading])

  const resultState = isRevealed ? (isCorrect === true ? "correct" : isSelected ? "wrong" : "other") : undefined

  return (
    <button
      ref={ref}
      onClick={onClick}
      disabled={disabled}
      aria-pressed={isSelected}
      data-result={resultState}
      className={cn(
        "choice-card flex min-h-11 w-full flex-col justify-start rounded-xl border-2 px-3 py-2 text-left transition-all duration-200 sm:px-3.5 sm:py-2.5",
        "disabled:cursor-not-allowed disabled:hover:scale-100",
        !isRevealed && !isSelected && "border-border/50 bg-secondary/30 hover:border-primary/50 hover:bg-secondary/50",
        !isRevealed && isSelected && "border-primary bg-primary/10",
        isRevealed && isCorrect === true && "border-success bg-success/10",
        isRevealed && isCorrect === false && isSelected && "border-destructive bg-destructive/10",
        isRevealed && isCorrect === false && !isSelected && "border-border/30 bg-secondary/20 opacity-50",
      )}
    >
      <div className="flex w-full items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span lang="ja" className="break-words text-lg font-medium leading-snug">{kanji.reading}</span>

          {(showReading || showMeaning) && (
            <div className="flex flex-col gap-0.5 text-xs leading-tight text-muted-foreground">
              {showReading && <span className="min-w-0 break-words">{romajiReading}</span>}
              {showMeaning && (
                <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 break-words">
                  <LangText lang={meaningLang} className="min-w-0 break-words">{meaning ?? "—"}</LangText>
                  {usedEnglishMeaning && (
                    <span
                      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border/50 px-1.5 py-[1px] text-[10px] text-muted-foreground/80"
                      title={t("kanji.fallback.englishMeaning")}
                    >
                      <Info className="h-3 w-3" />
                      <span>EN</span>
                    </span>
                  )}
                </span>
              )}
            </div>
          )}
        </div>
        {(resultState === "correct" || resultState === "wrong") && (
          <OptionStateIndicator state={resultState} t={t} className="mt-0.5 shrink-0" />
        )}
      </div>
    </button>
  )
}
