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
        "choice-card min-h-11 w-full px-3 py-2 sm:p-3 rounded-xl border-2 text-left transition-all duration-200",
        "",
        "disabled:cursor-not-allowed disabled:hover:scale-100",
        !isRevealed && !isSelected && "border-border/50 bg-secondary/30 hover:border-primary/50 hover:bg-secondary/50",
        !isRevealed && isSelected && "border-primary bg-primary/10",
        isRevealed && isCorrect === true && "border-success bg-success/10",
        isRevealed && isCorrect === false && isSelected && "border-destructive bg-destructive/10",
        isRevealed && isCorrect === false && !isSelected && "border-border/30 bg-secondary/20 opacity-50",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5 sm:gap-1">
          {}
          <span lang="ja" className="text-lg font-medium leading-snug sm:text-xl">{kanji.reading}</span>

          {}
          <div className="flex flex-col text-xs sm:text-sm text-muted-foreground leading-tight gap-0.5 sm:gap-1">
            {showReading && <span className="">{romajiReading}</span>}
            {showMeaning && (
              <span className="inline-flex items-center gap-2">
                <LangText lang={meaningLang}>{meaning ?? "—"}</LangText>
                {usedEnglishMeaning && (
                  <span
                    className="inline-flex items-center gap-1 text-[10px] text-muted-foreground/80 border border-border/50 rounded-full px-2 py-[1px]"
                    title={t("kanji.fallback.englishMeaning")}
                  >
                    <Info className="w-3 h-3" />
                    <span>EN</span>
                  </span>
                )}
              </span>
            )}
          </div>
        </div>
        {(resultState === "correct" || resultState === "wrong") && (
          <OptionStateIndicator state={resultState} t={t} className="mt-1" />
        )}
      </div>
    </button>
  )
}
