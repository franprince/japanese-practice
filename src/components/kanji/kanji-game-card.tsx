"use client"
import Link from "next/link"
import { useRef } from "react"
import type { PracticeReviewProps } from "@/hooks/use-mistake-review"
import type { KanjiEntry } from "@/lib/japanese/kanji"

import type { GameSessionProps } from "@/lib/core/game-session"

import { KanjiOptionCard } from "./kanji-option-card"
import type { KanjiDifficulty } from "@/lib/japanese/kanji"
import { Button } from "@/components/ui/button"
import { SpeakButton } from "@/components/ui/speak-button"
import { useAnnounce } from "@/components/ui/live-region"
import { Bookmark, BookOpen, Info } from "lucide-react"
import { useI18n, type Language } from "@/lib/i18n"
import { cn } from "@/lib/core"
import { useKanjiGame, type InitialKanjiEasyData } from "@/hooks/use-kanji-game"
import { useReviewDeck } from "@/hooks/use-review-deck"
import { ActionBar, GameCardContainer, QuestionDisplay, ResultDisplay } from "@/components/game/primitives"

interface KanjiGameCardProps extends GameSessionProps, PracticeReviewProps<KanjiEntry> {
  difficulty: KanjiDifficulty
  disableNext?: boolean
  initialEasyData?: InitialKanjiEasyData
}

export function KanjiGameCard({ difficulty, sessionId, onSessionEvent, disableNext = false, reviewQuestions, onQuestionMissed, onQuestionCorrect, initialEasyData }: KanjiGameCardProps) {
  const { t, lang } = useI18n()
  const announce = useAnnounce()
  const kanjiDeck = useReviewDeck("kanji")
  const firstOptionRef = useRef<HTMLButtonElement>(null)
  const {
    currentKanji, error, retry,
    options,
    selectedOption,
    isRevealed,
    isCorrect,
    handleOptionClick,
    handleNext,
    handleSkip,
  } = useKanjiGame({ difficulty, sessionId, onSessionEvent, disableNext, reviewQuestions, onQuestionMissed, onQuestionCorrect, initialEasyData })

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
  const feedback = isRevealed ? (isCorrect ? "correct" : "incorrect") : null
  const inReviewDeck = kanjiDeck.has(currentKanji)

  return (
    <GameCardContainer feedback={feedback}>
      <QuestionDisplay
        value={currentKanji.char}
        prompt={promptLabel}
        lang="ja"
      />

      <div id="kanji-options" className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
        {options.map((option, index) => (
          <KanjiOptionCard
            key={option.char}
            ref={index === 0 ? firstOptionRef : undefined}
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

      {isRevealed && (
        <div className="mt-4">
          <ResultDisplay
            isCorrect={isCorrect}
            expectedAnswer={meaning ?? t("meaning")}
            expectedAnswerLang={expectedMeaning.lang}
            userAnswer={selectedMeaning?.text ?? ""}
            userAnswerLang={selectedMeaning?.lang}
            romaji={currentKanji.reading ?? t("reading")}
            romajiLang={currentKanji.reading ? "ja" : undefined}
            t={t}
            additionalInfo={
              <div className="space-y-2.5">
                {(usedEnglishMeaning || levelLabel) && (
                  <div className="flex items-center justify-between">
                    {usedEnglishMeaning && (
                      <span
                        className="inline-flex items-center gap-1 text-[11px] text-muted-foreground border border-border/50 rounded-full px-2 py-[2px]"
                        title={t("kanji.fallback.englishMeaning")}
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
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <SpeakButton
                      text={currentKanji.reading || currentKanji.char}
                      showLabel
                      className="border border-border bg-card/80"
                    />
                    <button
                      type="button"
                      aria-pressed={inReviewDeck}
                      onClick={() => {
                        const result = kanjiDeck.toggle(currentKanji, "saved")
                        announce(t(result.saved ? "reviewDeck.savedToReview" : "reviewDeck.removedFromReview"))
                      }}
                      className={cn(
                        "inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition",
                        inReviewDeck
                          ? "border-primary/35 bg-primary-soft text-primary-soft-foreground hover:bg-primary-soft"
                          : "border-border bg-card/80 text-foreground hover:bg-secondary",
                      )}
                    >
                      <Bookmark className={cn("size-3.5", inReviewDeck && "fill-current")} aria-hidden="true" />
                      <span>{t(inReviewDeck ? "reviewDeck.removeFromReview" : "reviewDeck.saveToReview")}</span>
                    </button>
                  </div>
                  <Link
                    href={`/analyzer?q=${encodeURIComponent(currentKanji.char)}&kanji=${encodeURIComponent(currentKanji.char)}&from=kanji`}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-primary/35 bg-primary-soft px-3 text-xs font-semibold text-primary-soft-foreground transition hover:bg-primary-soft"
                  >
                    <BookOpen className="size-3.5" aria-hidden="true" />
                    <span>{t("studyBridge.inspectInAnalyzer")}</span>
                  </Link>
                </div>
              </div>
            }
          />
        </div>
      )}

      <div className="mt-4 border-t border-border/50 pt-2">
        <ActionBar
          showResult={isRevealed}
          onNext={handleNext}
          onSkip={handleSkip}
          skipDisabled={disableNext}
          nextDisabled={disableNext}
          returnFocusTarget={firstOptionRef}
          isReady={Boolean(currentKanji && options.length > 0)}
          nextLabel={t("nextKanji")}
          t={t}
        />
      </div>
    </GameCardContainer>
  )
}
