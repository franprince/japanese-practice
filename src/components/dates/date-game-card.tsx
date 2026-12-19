"use client"
import type { PracticeReviewProps } from "@/hooks/use-mistake-review"
import type { DateQuestion } from "@/lib/japanese/dates"

import type { GameSessionProps } from "@/lib/core/game-session"

import { Calendar, CalendarDays, Hash, Type } from "lucide-react"
import type { DateMode } from "@/lib/japanese/dates"
import { useI18n } from "@/lib/i18n"
import { useDateGame } from "@/hooks/use-date-game"
import { GameCardContainer, QuestionDisplay, ResultDisplay, ActionBar } from "@/components/game/primitives"

interface DateGameCardProps extends GameSessionProps, PracticeReviewProps<DateQuestion> {
  mode: DateMode
  disableNext?: boolean
  focusOnMount?: boolean
}

export function DateGameCard({ mode, sessionId, onSessionEvent, disableNext = false, focusOnMount = false, reviewQuestions, onQuestionMissed }: DateGameCardProps) {
  const { t } = useI18n()
  const {
    question,
    userInput,
    setUserInput,
    showResult,
    isCorrect,
    showNumbers,
    setShowNumbers,
    inputRef,
    roundId,
    handleSubmit,
    handleSkip,
    generateNewQuestion,
  } = useDateGame({ mode, sessionId, onSessionEvent, disableNext, t, reviewQuestions, onQuestionMissed })

  if (!question) return null

  const getModeIcon = () => {
    switch (mode) {
      case "week_days":
        return <CalendarDays className="w-5 h-5 text-primary" />
      case "full":
        return <Calendar className="w-5 h-5 text-primary" />
    }
  }

  const getPromptText = () => {
    switch (mode) {
      case "full":
        return t("writeFullDate")
      case "months":
        return t("writeMonthReading")
      case "week_days":
        return t("writeWeekDay")
    }
  }

  const handleInputChange = (value: string) => {
    if (showResult || disableNext) return
    setUserInput(value)
  }

  const usesNumberToggle = mode === "months"
  const toggleLabel = showNumbers ? t("showName") : t("showNumber")
  const displayValue = usesNumberToggle && showNumbers ? question.displayNumber : question.displayName || question.display
  const displayLang = /[\u3040-\u30ff\u3400-\u9fff]/.test(displayValue || "") ? "ja" : undefined
  const userAnswerLang = /[ぁ-ヿ一-龯]/.test(userInput) ? "ja" : undefined

  const feedback = showResult ? (isCorrect ? "correct" : "incorrect") : null

  return (
    <GameCardContainer feedback={feedback}>
      {usesNumberToggle && (
        <div className="mb-2 flex justify-end">
          <button
            type="button"
            onClick={() => setShowNumbers(!showNumbers)}
            aria-label={toggleLabel}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-secondary/50 px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            title={toggleLabel}
          >
            {showNumbers ? <Type className="h-4 w-4 shrink-0" aria-hidden="true" /> : <Hash className="h-4 w-4 shrink-0" aria-hidden="true" />}
            <span>{toggleLabel}</span>
          </button>
        </div>
      )}

      <QuestionDisplay
        value={displayValue || ""}
        prompt={getPromptText()}
        lang={displayLang}
        icon={getModeIcon()}
      />

      <div className="mb-3 sm:mb-4">
        <label htmlFor="date-answer" className="mb-1.5 block text-sm font-medium">{t("practice.dateLabel")}</label>
        <input
          id="date-answer"
          aria-invalid={showResult && !isCorrect}
          autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
          ref={inputRef}
          type="text"
          value={userInput}
          onChange={(e) => handleInputChange(e.target.value)}
          readOnly={showResult || disableNext}
          aria-disabled={showResult || disableNext}
          placeholder={t("typeHiraganaOrRomaji")}
          className={`
            notebook-answer w-full px-2 sm:px-4 py-2.5 text-base sm:text-lg text-center rounded-xl border-2 bg-background
            placeholder:text-muted-foreground placeholder:text-sm sm:placeholder:text-base focus:outline-none transition-all
            ${showResult || disableNext ? "border-border text-muted-foreground" : "border-border focus:border-primary"}
          `}
        />
      </div>

      {showResult && (
        <div className="mb-4">
          <ResultDisplay
            isCorrect={isCorrect}
            expectedAnswer={question.answer}
            expectedAnswerLang="ja"
            userAnswer={userInput}
            userAnswerLang={userAnswerLang}
            romaji={question.romaji}
            additionalInfo={question.kanji && <p lang="ja" className="text-lg text-primary">{question.kanji}</p>}
            speechText={question.answer}
            t={t}
          />
        </div>
      )}

      <ActionBar
        showResult={showResult}
        onSubmit={handleSubmit}
        onNext={generateNewQuestion}
        onSkip={handleSkip}
        submitDisabled={disableNext || !userInput.trim()}
        skipDisabled={disableNext}
        nextDisabled={disableNext}
        returnFocusTarget={inputRef}
        roundKey={roundId}
        focusOnMount={focusOnMount}
        nextLabel={t("nextDate")}
        t={t}
      />
    </GameCardContainer>
  )
}
