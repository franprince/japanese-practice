"use client"
import type { PracticeReviewProps } from "@/hooks/use-mistake-review"
import type { WordQuestion } from "@/lib/japanese/words"

import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/core"
import type { GameSessionProps } from "@/lib/core/game-session"
import type { WordFilter } from "@/lib/japanese/words"
import { useI18n } from "@/lib/i18n"
import type { GameMode, WordsGameType } from "@/types/game"
import Link from "next/link"
import { BookOpen, Check, ExternalLink, X } from "lucide-react"
import { useWordGame } from "@/hooks/use-word-game"
import { useGameFocusHandoff } from "@/hooks/use-game-focus-handoff"
import { GameCardContainer, QuestionDisplay, AnswerSection, ResultDisplay, ActionBar, OptionStateIndicator } from "@/components/game/primitives"
import { SpeakButton } from "@/components/ui/speak-button"
import { useAnnounce } from "@/components/ui/live-region"
import { useEffect, useRef } from "react"
import { preloadKanaDictionary } from "@/lib/japanese/shared"
import { extractFirstKanji } from "@/lib/review-deck"

function FeedbackIcon({ feedback }: { feedback: "correct" | "incorrect" | null }) {
  if (!feedback) return null
  return (
    <div
      className={cn(
        "absolute right-4 top-1/2 -translate-y-1/2",
        feedback === "correct" ? "text-success" : "text-destructive"
      )}
    >
      {feedback === "correct" ? <Check className="w-5 h-5" /> : <X className="w-5 h-5" />}
    </div>
  )
}

interface GameCardProps extends GameSessionProps, PracticeReviewProps<WordQuestion> {
  mode: GameMode
  filter: WordFilter
  gameType: WordsGameType
  suppressFocus?: boolean
  onRequestOpenSettings?: () => void
  disableNext?: boolean
  paused?: boolean
  onIncorrectCharsChange?: (chars: Map<string, { count: number; romaji: string }>) => void
}

export function GameCard({
  mode,
  filter,
  gameType,
  sessionId,
  onSessionEvent,
  suppressFocus = false,
  onRequestOpenSettings,
  disableNext = false,
  paused = false,
  onIncorrectCharsChange,
  reviewQuestions,
  onQuestionMissed,
  onQuestionCorrect,
}: GameCardProps) {
  const { t, lang } = useI18n()

  const firstGuessOptionRef = useRef<HTMLButtonElement>(null)
  const nextButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    preloadKanaDictionary()
  }, [])

  const {
    currentWord,
    userInput,
    setUserInput,
    feedback,
    noWordsAvailable,
    loadError,
    isLoading,
    displayRomaji,
    errorDetails,
    incorrectChars,
    inputRef,
    options,
    selectedOption,
    roundId,
    checkAnswer,
    skipWord,
    loadNewWord,
  } = useWordGame({
    mode,
    filter,
    gameType,
    disableNext,
    paused,
    suppressFocus,
    lang,
    sessionId,
    onSessionEvent,
    onIncorrectCharsChange,
    reviewQuestions,
    onQuestionMissed,
    onQuestionCorrect,
  })

  useGameFocusHandoff({
    showResult: feedback !== null,
    nextDisabled: disableNext,
    suppressFocus,
    nextButtonRef,
    returnFocusTarget: gameType === "guess" ? firstGuessOptionRef : inputRef,
    isReady: !isLoading && Boolean(currentWord),
    roundKey: roundId,
  })

  
  const announce = useAnnounce()
  useEffect(() => {
    if (isLoading) announce(t("loading"))
    else if (noWordsAvailable && !loadError) announce(t("noWordsTitle"))
  }, [announce, isLoading, loadError, noWordsAvailable, t])

  if (isLoading) {
    return (
      <div className="w-full max-w-none mx-auto">
        <GameCardContainer feedback={null} className="backdrop-blur-sm">
          <QuestionDisplay
            value=""
            prompt={t(gameType === "guess" ? "practice.choosePrompt" : "practice.readPrompt")}
            lang="ja"
            loading
            loadingLabel={t("loading")}
            skeletonVariant="squares"
            skeletonCount={gameType === "guess" ? 1 : 3}
          />

          <AnswerSection>
            {gameType === "guess" ? (
              <div aria-busy="true" className="grid grid-cols-1 gap-2 w-full sm:grid-cols-3">
                {[0, 1, 2].map((index) => (
                  <div
                    key={index}
                    aria-hidden="true"
                    className="guess-option flex min-h-12 items-center justify-center rounded-md border border-border/50 bg-secondary/30 p-3"
                  >
                    <span className="h-5 w-16 rounded bg-muted motion-safe:animate-pulse" />
                  </div>
                ))}
              </div>
            ) : (
              <div className="relative">
                <label htmlFor="word-answer" className="mb-2 block text-sm font-medium">{t("practice.romajiLabel")}</label>
                <Input
                  id="word-answer"
                  ref={inputRef}
                  type="text"
                  value=""
                  readOnly
                  aria-disabled="true"
                  placeholder={t("placeholder")}
                  className="notebook-answer text-center text-lg h-14 font-mono bg-background/50 border-2 border-border/50"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                />
              </div>
            )}

            <ActionBar
              showResult={false}
              onSubmit={gameType === "guess" ? undefined : checkAnswer}
              onNext={loadNewWord}
              onSkip={skipWord}
              submitDisabled
              skipDisabled
              nextDisabled
              suppressFocus={suppressFocus}
              returnFocusTarget={gameType === "guess" ? firstGuessOptionRef : inputRef}
              nextButtonRef={nextButtonRef}
              isReady={false}
              manageFocus={false}
              nextLabel={t("nextWord")}
              t={t}
            />
          </AnswerSection>
        </GameCardContainer>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="w-full max-w-none mx-auto">
        <Card role="alert" className="border-border/50 bg-card/80 backdrop-blur-sm">
          <CardContent className="py-12 text-center space-y-4">
            <p className="text-muted-foreground">{t("practice.loadingError")}</p>
            <Button onClick={() => void loadNewWord()} className="min-h-11">
              {t("practice.retry")}
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }




  if (noWordsAvailable) {
    return (
      <div className="w-full max-w-none mx-auto">
        <Card className="border-border/50 bg-card/80 backdrop-blur-sm">
          <CardContent className="py-12 text-center space-y-4">
            <div>
              <p className="text-muted-foreground mb-2">{t("noWordsTitle")}</p>
              <p className="text-sm text-muted-foreground">{t("noWordsBody")}</p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              className="cursor-pointer"
              onClick={() => onRequestOpenSettings?.()}
            >
              {t("settings")}
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (!currentWord) return null

  return (
    <div className="w-full max-w-none mx-auto">

      <GameCardContainer
        feedback={feedback}
        className="backdrop-blur-sm"
      >

        <QuestionDisplay
          value={currentWord.kana}
          prompt={t(gameType === "guess" ? "practice.choosePrompt" : "practice.readPrompt")}
          lang="ja"
        />

        <AnswerSection>
          {gameType === "guess" ? (
            <div className="grid grid-cols-1 gap-2 w-full sm:grid-cols-3">
              {options ? (
                options.map((option, index) => {
                  const isSelected = selectedOption === option
                  const isCorrectOption = option === currentWord.romaji
                  const resultState = feedback !== null
                    ? isCorrectOption
                      ? "correct"
                      : isSelected
                        ? "wrong"
                        : "other"
                    : undefined

                  return (
                    <Button
                      key={option}
                      ref={index === 0 ? firstGuessOptionRef : undefined}
                      data-testid="guess-option"
                      aria-pressed={isSelected}
                      data-result={resultState}
                      variant={feedback === null ? "outline" : isCorrectOption ? "success" : "secondary"}
                      className={cn(
                        "guess-option min-h-12 h-auto whitespace-normal break-words p-3 font-hand text-xl",
                        feedback !== null && isCorrectOption && "is-answer border-success bg-success/15 text-foreground disabled:opacity-100",
                        resultState === "wrong" && "border-destructive bg-destructive/10 text-foreground disabled:opacity-100"
                      )}
                      onClick={() => {
                        if (feedback === null) {
                          setUserInput(option)
                          checkAnswer(option)
                        }
                      }}
                      disabled={feedback !== null || disableNext}
                    >
                      <span className="min-w-0 break-words">{option}</span>
                      {(resultState === "correct" || resultState === "wrong") && (
                        <OptionStateIndicator state={resultState} t={t} />
                      )}
                    </Button>
                  )
                })
              ) : (
                <div role="alert" className="col-span-full space-y-3 rounded-xl border bg-card p-5 text-center">
                  <p className="text-muted-foreground">{t("practice.loadingError")}</p>
                  <Button onClick={() => void loadNewWord()} className="min-h-11">
                    {t("practice.retry")}
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <div className="relative">
              <label htmlFor="word-answer" className="mb-2 block text-sm font-medium">{t("practice.romajiLabel")}</label>
              <Input
                id="word-answer"
                aria-invalid={feedback === "incorrect"}
                ref={inputRef}
                type="text"
                value={userInput}
                onChange={(e) => setUserInput(e.target.value)}
                placeholder={t("placeholder")}
                className={cn(
                  "notebook-answer text-center text-lg h-14 font-mono bg-background/50 border-2",
                  "transition-[box-shadow,background-color] duration-200", // Focused transition only for specific props
                  feedback === "correct" && "border-success",
                  feedback === "incorrect" && "border-destructive",
                  !feedback && "border-border/50 focus:border-primary focus:ring-1 focus:ring-primary/20"
                )}
                readOnly={feedback !== null || disableNext}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
              />
              <div className="pointer-events-none absolute inset-x-0 bottom-7"><FeedbackIcon feedback={feedback} /></div>
            </div>
          )}

          {feedback !== null && (
            <ResultDisplay
              isCorrect={feedback === "correct"}
              expectedAnswer={displayRomaji || currentWord.romaji}
              userAnswer={userInput}
              t={t}
              additionalInfo={
                <div className="space-y-3 text-center">
                  {feedback === "incorrect" && errorDetails && errorDetails.characters.length > 0 && (
                    <div>
                      <p className="text-xs text-muted-foreground mb-2">{t("yourAnswer") || "Your Answer"}</p>
                      <div className="flex flex-wrap justify-center gap-1">
                        {errorDetails.characters.map((char, idx) => (
                          <div
                            key={idx}
                            className={cn(
                              "flex flex-col items-center px-2 py-1 rounded-md text-sm font-mono bg-card border",
                              char.isCorrect
                                ? "text-success border-success"
                                : "text-destructive border-destructive"
                            )}
                          >
                            <span lang="ja" className="text-lg">{char.kana}</span>
                            <span className="break-all text-xs">
                              {char.userInput || "—"}
                              {!char.isCorrect && char.expectedRomaji[0] && (
                                <span className="text-foreground"> → {char.expectedRomaji[0]}</span>
                              )}
                            </span>
                          </div>
                        ))}
                        {errorDetails.extraInput && (
                          <div className="flex flex-col items-center px-2 py-1 rounded-md text-sm font-mono bg-card text-destructive border border-destructive">
                            <span className="text-lg">?</span>
                            <span className="break-all text-xs">{errorDetails.extraInput}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {currentWord.meaning && (
                    <div className={cn(feedback === "incorrect" && errorDetails && errorDetails.characters.length > 0 && "pt-2 border-t border-border/30")}>
                      <p className="text-xs text-muted-foreground mb-1">{t("meaning")}</p>
                      <p className="text-base text-foreground">{currentWord.meaning}</p>
                    </div>
                  )}

                  {currentWord.kanji && (
                    <div className={cn(((feedback === "incorrect" && errorDetails && errorDetails.characters.length > 0) || currentWord.meaning) && "pt-2 border-t border-border/30")}>
                      <p className="text-xs text-muted-foreground mb-1">{t("word")}</p>
                      <p lang="ja" className="text-lg font-medium text-foreground">{currentWord.kanji}</p>
                    </div>
                  )}

                  {(() => {
                    const query = currentWord.kanji || currentWord.kana
                    const firstKanji = extractFirstKanji(currentWord.kanji)
                    const params = new URLSearchParams({ q: query, from: "words" })
                    if (firstKanji) params.set("kanji", firstKanji)
                    const analyzerHref = `/analyzer?${params.toString()}`
                    return (
                      <div className="flex flex-wrap items-center justify-center gap-2 pt-2 border-t border-border/30">
                        <SpeakButton text={query} showLabel className="border border-border bg-card/80" />
                        <Link
                          href={analyzerHref}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-primary/35 bg-primary-soft px-3 text-xs font-semibold text-primary-soft-foreground transition hover:bg-primary-soft"
                        >
                          <BookOpen className="size-3.5" aria-hidden="true" />
                          <span>{t("studyBridge.inspectInAnalyzer")}</span>
                        </Link>
                        {currentWord.kanji && (
                          <a
                            href={`https://jisho.org/search/${encodeURIComponent(currentWord.kanji)}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs text-muted-foreground transition hover:text-foreground hover:underline"
                          >
                            <span>{t("studyBridge.openInJisho")}</span>
                            <span className="sr-only"> {t("common.opensInNewTab")}</span>
                            <ExternalLink className="size-3" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    )
                  })()}
                </div>
              }
            />
          )}

          <ActionBar
            showResult={feedback !== null}
            onSubmit={gameType === "guess" ? undefined : checkAnswer}
            onNext={loadNewWord}
            onSkip={skipWord}
            submitDisabled={disableNext || gameType === "guess" || !userInput.trim()}
            skipDisabled={disableNext}
            nextDisabled={disableNext}
            suppressFocus={suppressFocus}
            returnFocusTarget={gameType === "guess" ? firstGuessOptionRef : inputRef}
            nextButtonRef={nextButtonRef}
            manageFocus={false}
            nextLabel={t("nextWord")}
            t={t}
          />
        </AnswerSection>
      </GameCardContainer>

      {incorrectChars.size > 0 && (
        <details className="mt-4 text-sm">
          <summary className="min-h-11 py-3">{t("practice.reviewDetails")}</summary>
          <p className="text-xs text-muted-foreground mb-2 uppercase tracking-wider">
            {t("incorrectChars") || "Characters to practice"}
          </p>
          <div className="flex flex-wrap justify-center gap-1">
            {Array.from(incorrectChars.entries())
              .sort(([, a], [, b]) => b.count - a.count)
              .map(([kana, { count, romaji }]) => (
                <div
                  key={kana}
                  className="flex items-center gap-1 px-2 py-1 rounded-md text-sm font-mono bg-destructive-soft text-destructive-soft-foreground border border-destructive/20"
                >
                  <span lang="ja" className="text-lg">{kana}</span>
                  <span className="text-xs">({romaji}) ×{count}</span>
                </div>
              ))}
          </div>
        </details>
      )}
    </div>
  )
}
