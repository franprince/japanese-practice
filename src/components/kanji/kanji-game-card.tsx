"use client"
import type { PracticeReviewProps } from "@/hooks/use-mistake-review"
import type { KanjiEntry } from "@/lib/japanese/kanji"

import type { GameSessionProps } from "@/lib/core/game-session"

import { KanjiOptionCard } from "./kanji-option-card"
import type { KanjiDifficulty } from "@/lib/japanese/kanji"
import { Button } from "@/components/ui/button"
import { ArrowRight, Info } from "lucide-react"
import { useI18n, type Language } from "@/lib/i18n"
import { useKanjiGame } from "@/hooks/use-kanji-game"
import { ResultDisplay } from "@/components/game/primitives"

interface KanjiGameCardProps extends GameSessionProps, PracticeReviewProps<KanjiEntry> {
  difficulty: KanjiDifficulty
  disableNext?: boolean
}

export function KanjiGameCard({ difficulty, sessionId, onSessionEvent, disableNext = false, reviewQuestions, onQuestionMissed }: KanjiGameCardProps) {
  const { t, lang } = useI18n()
  const {
    currentKanji, error, retry,
    options,
    selectedOption,
    isRevealed,
    isCorrect,
    handleOptionClick,
    handleNext,
  } = useKanjiGame({ difficulty, sessionId, onSessionEvent, disableNext, reviewQuestions, onQuestionMissed })

  if (error) return <div role="alert" className="space-y-3 rounded-xl border bg-card p-5"><p>{t("practice.loadingError")}</p><Button onClick={retry} className="min-h-11">{t("practice.retry")}</Button></div>
  if (!currentKanji) return <p role="status" className="rounded-xl border bg-card p-8 text-center">{t("loading")}</p>

  const resolveMeaning = (entry: KanjiEntry): { text?: string; lang?: Language } => {
    if (lang === "es") {
      if (entry.meaning_es) return { text: entry.meaning_es }
      if (entry.meaning_en) return { text: entry.meaning_en, lang: "en" }
      return {}
    }
    if (entry.meaning_en) {
      return { text: entry.meaning_en, lang: lang === "en" ? undefined : "en" }
    }
    if (entry.meaning_es) {
      return { text: entry.meaning_es, lang: "es" }
    }
    return {}
  }

  const expectedMeaning = resolveMeaning(currentKanji)
  const selectedMeaning = selectedOption ? resolveMeaning(selectedOption) : undefined
  const meaning = expectedMeaning.text
  const usedEnglishMeaning = lang === "es" && !currentKanji.meaning_es && !!currentKanji.meaning_en
  const levelLabel = currentKanji.jlpt ? currentKanji.jlpt.toUpperCase().replace("JLPT-", "JLPT ") : null
  const promptLabel = t("practice.choosePrompt")

  return (
    <div className="space-y-3">
      <div className="ink-card relative overflow-hidden p-4 text-center sm:p-5">
        <div className="theme-wash absolute inset-0 bg-gradient-to-br from-primary/5 via-transparent to-accent/5 pointer-events-none" />

        <p className="text-xs uppercase tracking-widest text-muted-foreground mb-4">{promptLabel}</p>

        <div data-testid="question-display" lang="ja" className="question-cells relative mb-4 flex justify-center font-hand text-6xl font-semibold sm:text-7xl"><span className="genko-cell flex size-24 items-center justify-center sm:size-28">{currentKanji.char}</span></div>

        {isRevealed && (
          <div className="mt-4">
            <ResultDisplay
              isCorrect={isCorrect}
              expectedAnswer={meaning ?? t("meaning")}
              expectedAnswerLang={expectedMeaning.lang}
              userAnswer={selectedMeaning?.text ?? ""}
              userAnswerLang={selectedMeaning?.lang}
              romaji={currentKanji.reading ?? t("reading")}
              t={t}
              additionalInfo={
                <div className="flex items-center justify-between">
                  {usedEnglishMeaning && (
                    <span
                      className="inline-flex items-center gap-1 text-[11px] text-muted-foreground/80 border border-border/50 rounded-full px-2 py-[2px]"
                      title="Meaning shown in English (missing Spanish translation)"
                    >
                      <Info className="w-3 h-3" />
                      <span>EN</span>
                    </span>
                  )}
                  {levelLabel && (
                    <span className="text-[10px] px-2 py-1 rounded-full border border-border/50 text-muted-foreground uppercase tracking-wide ml-auto">
                      {levelLabel}
                    </span>
                  )}
                </div>
              }
            />
          </div>
        )}
      </div>

      <div className="flex justify-center">
        {isRevealed && (
          <Button onClick={handleNext} size="lg" className="ink-button min-h-11 w-full gap-2" disabled={disableNext}>
            {t("nextKanji")}
            <ArrowRight className="w-4 h-4" />
          </Button>
        )}
      </div>

      <div id="kanji-options" className="grid grid-cols-1 gap-3">
        {options.map((option) => (
          <KanjiOptionCard
            key={option.char}
            kanji={option}
            difficulty={difficulty}
            language={lang}
            isSelected={selectedOption?.char === option.char}
            isCorrect={isRevealed ? option.char === currentKanji.char : null}
            isRevealed={isRevealed}
            onClick={() => handleOptionClick(option)}
            disabled={isRevealed || disableNext}
          />
        ))}
      </div>

    </div>
  )
}
