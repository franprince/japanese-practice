"use client"

import { useEffect, useState } from "react"
import { Info } from "lucide-react"

import { cn } from "@/lib/core"
import { LangText } from "@/components/ui/lang-text"
import { kanaToRomaji } from "@/lib/japanese/words"
import { getKanaRomajiMap } from "@/lib/japanese/shared"
import type { KanjiEntry, KanjiDifficulty } from "@/lib/japanese/kanji"
import type { Language } from "@/lib/i18n"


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
}: KanjiOptionCardProps) {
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

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      data-result={isRevealed ? (isCorrect === true ? "correct" : isSelected ? "wrong" : "other") : undefined}
      className={cn(
        "choice-card w-full p-3 rounded-xl border-2 text-left transition-all duration-200",
        "",
        "disabled:cursor-not-allowed disabled:hover:scale-100",
        !isRevealed && !isSelected && "border-border/50 bg-secondary/30 hover:border-primary/50 hover:bg-secondary/50",
        !isRevealed && isSelected && "border-primary bg-primary/10",
        isRevealed && isCorrect === true && "border-success bg-success/10",
        isRevealed && isCorrect === false && isSelected && "border-destructive bg-destructive/10",
        isRevealed && isCorrect === false && !isSelected && "border-border/30 bg-secondary/20 opacity-50",
      )}
    >
      <div className="flex flex-col gap-1">
        {}
        <span lang="ja" className="text-xl font-medium">{kanji.reading}</span>

        {}
        <div className="flex flex-col text-sm text-muted-foreground mt-1 leading-tight gap-1.5">
          {showReading && <span className="">{romajiReading}</span>}
          {showMeaning && (
            <span className="inline-flex items-center gap-2">
              <LangText lang={meaningLang}>{meaning ?? "—"}</LangText>
              {usedEnglishMeaning && (
                <span
                  className="inline-flex items-center gap-1 text-[10px] text-muted-foreground/80 border border-border/50 rounded-full px-2 py-[1px]"
                  title="Meaning shown in English (missing Spanish translation)"
                >
                  <Info className="w-3 h-3" />
                  <span>EN</span>
                </span>
              )}
            </span>
          )}
        </div>
      </div>
    </button>
  )
}
