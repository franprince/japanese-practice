"use client"
import { useEffect, useRef } from "react"
import type { PracticeReviewProps } from "@/hooks/use-mistake-review"

import type { GameSessionProps } from "@/lib/core/game-session"

import { Button } from "@/components/ui/button"
import { NumberPad } from "@/components/numbers/number-pad"
import { ArrowRight, SkipForward } from "lucide-react"
import {
  getKanjiNumberPadKeys,
  numberPadKeysArabic,
  type Difficulty,
} from "@/lib/japanese/numbers"
import { useI18n } from "@/lib/i18n"
import { useNumberGame } from "@/hooks/use-number-game"
import { useGameFocusHandoff } from "@/hooks/use-game-focus-handoff"
import { GameCardContainer, QuestionDisplay, ResultDisplay } from "@/components/game/primitives"
import { useAnnounce } from "@/components/ui/live-region"

interface NumberGameCardProps extends GameSessionProps, PracticeReviewProps<number> {
  difficulty: Difficulty
  mode: "arabicToKanji" | "kanjiToArabic"
  disableNext?: boolean
  focusOnMount?: boolean
}

export function NumberGameCard({ difficulty, mode, sessionId, onSessionEvent, disableNext = false, focusOnMount = false, reviewQuestions, onQuestionMissed }: NumberGameCardProps) {
  const { t, lang } = useI18n()
  const announce = useAnnounce()
  const nextButtonRef = useRef<HTMLButtonElement>(null)
  const firstPadKeyRef = useRef<HTMLButtonElement>(null)
  const {
    isReady,
    userAnswer,
    showResult,
    isCorrect,
    shuffleNumbers,
    setShuffleNumbers,
    questionText,
    correctAnswerDisplay,
    correctAnswerRomaji,
    correctAnswerHiragana,
    handleKeyPress,
    handleDelete,
    handleClear,
    handleSubmit,
    handleNext,
    handleSkip,
  } = useNumberGame({ difficulty, mode, lang, sessionId, onSessionEvent, disableNext, reviewQuestions, onQuestionMissed })

  const previousStateRef = useRef({
    initialized: false,
    questionText,
    showResult,
    userAnswer,
  })

  useEffect(() => {
    const previous = previousStateRef.current
    previousStateRef.current = { initialized: true, questionText, showResult, userAnswer }

    if (!isReady || !previous.initialized) return
    if (showResult || previous.showResult || previous.questionText !== questionText) return
    if (previous.userAnswer === userAnswer) return

    announce(userAnswer || t("clear"))
  }, [announce, isReady, questionText, showResult, t, userAnswer])

  useGameFocusHandoff({
    showResult,
    nextDisabled: disableNext,
    nextButtonRef,
    returnFocusTarget: firstPadKeyRef,
    isReady,
    focusOnMount,
  })

  if (!isReady) return null

  const promptLabel = mode === "arabicToKanji" ? t("writeInJapanese") : t("writeInArabic")

  
  const feedback = showResult ? (isCorrect ? "correct" : "incorrect") : null

  return (
    <div className="space-y-4">
      <GameCardContainer feedback={feedback} className="backdrop-blur-sm">
        <QuestionDisplay
          value={questionText}
          prompt={promptLabel}
          lang={mode === "kanjiToArabic" ? "ja" : undefined}
        />

        <div role="group" aria-label={t("practice.answerLabel")}
          className="notebook-answer-line min-h-10 sm:min-h-11 flex items-center justify-center rounded-xl bg-secondary/30 border border-border mb-3">
          {userAnswer ? (
            <span
              lang={mode === "arabicToKanji" ? "ja" : undefined}
              className="break-all font-hand text-2xl font-medium text-foreground"
            >
              {userAnswer}
            </span>
          ) : (
            <span className="text-muted-foreground text-sm sm:text-base">{t("useKeypadBelow")}</span>
          )}
        </div>

        {showResult && (
          <ResultDisplay
            isCorrect={isCorrect}
            expectedAnswer={correctAnswerDisplay}
            expectedAnswerLang={mode === "arabicToKanji" ? "ja" : undefined}
            userAnswer={userAnswer || "—"}
            userAnswerLang={mode === "arabicToKanji" ? "ja" : undefined}
            romaji={correctAnswerRomaji}
            additionalInfo={
              correctAnswerHiragana ? (
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                  <span className="text-muted-foreground">{t("hiraganaLabel")}:</span>
                  <span
                    lang="ja"
                    className="min-w-0 break-words text-right font-hand text-base font-medium text-foreground [overflow-wrap:anywhere]"
                  >
                    {correctAnswerHiragana}
                  </span>
                </div>
              ) : undefined
            }
            speechText={correctAnswerHiragana.replace(/ /g, "")}
            t={t}
          />
        )}
      <div className="mt-3 space-y-1.5 sm:mt-4 sm:space-y-2">
        {showResult ? (
          <div className="flex justify-center">
            <Button
              ref={nextButtonRef}
              onClick={handleNext}
              className="ink-button w-full min-h-11 h-12 text-base font-medium bg-primary text-primary-foreground hover:bg-primary/90 sm:h-14 sm:text-lg"
              disabled={disableNext}
            >
              {t("nextNumber")}
              <ArrowRight className="ml-2 h-5 w-5" />
            </Button>
          </div>
        ) : (
          <>
            <NumberPad
              firstKeyRef={firstPadKeyRef}
              submitDisabled={!userAnswer.trim()}
              onKeyPress={handleKeyPress}
              onDelete={handleDelete}
              onClear={handleClear}
              onSubmit={handleSubmit}
              disabled={showResult || disableNext}
              shuffleNumbers={shuffleNumbers}
              onShuffleChange={mode === "arabicToKanji" ? setShuffleNumbers : undefined}
              keys={mode === "arabicToKanji" ? getKanjiNumberPadKeys(difficulty) : numberPadKeysArabic}
              keyLang={mode === "arabicToKanji" ? "ja" : undefined}
              disableShuffle={mode === "kanjiToArabic"}
            />
            <div className="flex justify-center">
              <Button variant="ghost" onClick={handleSkip} disabled={disableNext} className="min-h-11 text-muted-foreground hover:text-foreground">
                <SkipForward className="h-4 w-4 mr-1" />
                {t("skip")}
              </Button>
            </div>
          </>
        )}
      </div>
      </GameCardContainer>
    </div>
  )
}
