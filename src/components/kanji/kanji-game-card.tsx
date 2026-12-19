"use client"
import Link from "next/link"
import { useEffect, useRef } from "react"
import { useAnnounce } from "@/components/ui/live-region"
import type { PracticeReviewProps } from "@/hooks/use-mistake-review"
import type { KanjiEntry } from "@/lib/japanese/kanji"

import type { GameSessionProps } from "@/lib/core/game-session"

import { KanjiOptionCard } from "./kanji-option-card"
import type { KanjiDifficulty } from "@/lib/japanese/kanji"
import { Button } from "@/components/ui/button"
import { Bookmark, BookOpen, Info } from "lucide-react"
import { useI18n, type Language } from "@/lib/i18n"
import { cn } from "@/lib/core"
import { useKanjiGame, type InitialKanjiQuestion } from "@/hooks/use-kanji-game"
import { useReviewDeck } from "@/hooks/use-review-deck"
import { ActionBar, GameCardContainer, QuestionDisplay, ResultDisplay } from "@/components/game/primitives"

interface KanjiGameCardProps extends GameSessionProps, PracticeReviewProps<KanjiEntry> {
  difficulty: KanjiDifficulty
  disableNext?: boolean
  focusOnMount?: boolean
  initialEasyQuestion?: InitialKanjiQuestion
}

export function KanjiGameCard({ difficulty, sessionId, onSessionEvent, disableNext = false, focusOnMount = false, reviewQuestions, onQuestionMissed, onQuestionCorrect, initialEasyQuestion }: KanjiGameCardProps) {
  const { t, lang } = useI18n()
  const announce = useAnnounce()
  const kanjiDeck = useReviewDeck("kanji")
  const firstOptionRef = useRef<HTMLButtonElement>(null)
  const lastStatusRef = useRef<"loading" | "error" | "ready" | null>(null)
  const {
    currentKanji, error, retry,
    options,
    selectedOption,
    isRevealed,
    isCorrect,
    handleOptionClick,
    handleNext,
    handleSkip,
  } = useKanjiGame({ difficulty, sessionId, onSessionEvent, disableNext, reviewQuestions, onQuestionMissed, onQuestionCorrect, initialEasyQuestion })

  const status: "loading" | "error" | "ready" = error ? "error" : !currentKanji ? "loading" : "ready"
  useEffect(() => {
    if (lastStatusRef.current === status) return
    lastStatusRef.current = status
    if (status === "error") announce(t("practice.loadingError"), "assertive")
    else if (status === "loading") announce(t("loading"), "polite")
  }, [announce, status, t])

  if (error) return <div className="space-y-3 rounded-xl border bg-card p-5"><p>{t("practice.loadingError")}</p><Button onClick={retry} className="min-h-11">{t("practice.retry")}</Button></div>
  if (!currentKanji) return <p className="rounded-xl border bg-card p-8 text-center">{t("loading")}</p>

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
  const selectedUsedEnglishMeaning =
    lang === "es" && Boolean(selectedOption && !selectedOption.meaning_es && selectedOption.meaning_en)
  const levelLabel = currentKanji.jlpt ? currentKanji.jlpt.toUpperCase().replace("JLPT-", "JLPT ") : null
  const promptLabel = t("practice.choosePrompt")
  const feedback = isRevealed ? (isCorrect ? "correct" : "incorrect") : null
  const englishFallbackPill = (
    <span
      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border/50 px-1.5 py-[1px] text-[10px] text-muted-foreground"
      title={t("kanji.fallback.englishMeaning")}
    >
      <Info className="h-3 w-3" aria-hidden="true" />
      <span>EN</span>
    </span>
  )
  const inReviewDeck = kanjiDeck.has(currentKanji)
  const resultActions = (
    <>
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
            ? "border-primary bg-primary-soft text-primary-soft-foreground hover:bg-primary-soft"
            : "border-border bg-card/80 text-foreground hover:bg-secondary",
        )}
      >
        <Bookmark className={cn("size-3.5", inReviewDeck && "fill-current")} aria-hidden="true" />
        <span>{t(inReviewDeck ? "reviewDeck.removeFromReview" : "reviewDeck.saveToReview")}</span>
      </button>
      <Link
        href={`/analyzer?q=${encodeURIComponent(currentKanji.char)}&kanji=${encodeURIComponent(currentKanji.char)}&from=kanji`}
        className="inline-flex h-8 min-w-0 items-center gap-1.5 rounded-lg border border-primary bg-primary-soft px-2.5 text-xs font-semibold text-primary-soft-foreground transition hover:bg-primary-soft sm:px-3"
      >
        <BookOpen className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">{t("studyBridge.inspectInAnalyzer")}</span>
      </Link>
    </>
  )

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
            expectedAnswer={currentKanji.reading ?? t("reading")}
            expectedAnswerLang={currentKanji.reading ? "ja" : undefined}
            expectedSubtext={meaning}
            expectedSubtextLang={expectedMeaning.lang}
            expectedSubtextBadge={usedEnglishMeaning ? englishFallbackPill : undefined}
            userAnswer={selectedOption?.reading ?? ""}
            userAnswerLang={selectedOption?.reading ? "ja" : undefined}
            userSubtext={selectedMeaning?.text}
            userSubtextLang={selectedMeaning?.lang}
            userSubtextBadge={selectedUsedEnglishMeaning ? englishFallbackPill : undefined}
            headerMeta={
              levelLabel ? (
                <span className="rounded-full border border-border/60 bg-card/80 px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  {levelLabel}
                </span>
              ) : undefined
            }
            speechText={currentKanji.reading || currentKanji.char}
            t={t}
            actions={resultActions}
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
          focusOnMount={focusOnMount}
          nextLabel={t("nextKanji")}
          t={t}
        />
      </div>
    </GameCardContainer>
  )
}
