"use client"
import type { PracticeReviewProps } from "./use-mistake-review"

import { useState, useCallback, useRef, useMemo } from "react"
import { generateDateQuestion, type DateMode, type DateQuestion } from "@/lib/japanese/dates"
import { createRandomSeed, createSeededRandom } from "@/lib/core/random"
import { useBaseGame } from "./use-base-game"
import { useHydrated } from "./use-hydrated"
import type { GameSessionProps } from "@/lib/core/game-session"
import { useKeyboardNavigation } from "./use-keyboard-navigation"
import type { TranslationKey } from "@/lib/i18n/translations"

export interface UseDateGameProps extends GameSessionProps, PracticeReviewProps<DateQuestion> {
    mode: DateMode
    disableNext?: boolean
    paused?: boolean
    t: (key: TranslationKey) => string
}

export interface UseDateGameReturn {
    
    question: DateQuestion | null
    userInput: string
    setUserInput: (value: string) => void
    showResult: boolean
    isCorrect: boolean
    showNumbers: boolean
    setShowNumbers: (value: boolean) => void
    inputRef: React.RefObject<HTMLInputElement | null>
    roundId: number

    
    handleSubmit: () => void
    handleSkip: () => void
    generateNewQuestion: () => void
}

export function useDateGame({
    mode,
    sessionId,
    onSessionEvent,
    disableNext = false,
    paused = false,
    reviewQuestions,
    onQuestionMissed,
    t,
}: UseDateGameProps): UseDateGameReturn {
    const hydrated = useHydrated()
    const canStart = hydrated && !paused
    const [round, setRound] = useState<{ sessionId: number; mode: DateMode; index: number; id: number; seed: number; input: string } | null>(null)
    if (canStart && (!round || round.sessionId !== sessionId || (!disableNext && round.mode !== mode))) {
        setRound({ sessionId, mode, index: 0, id: (round?.id ?? 0) + 1, seed: createRandomSeed(), input: "" })
    }
    const isReady = Boolean(canStart && round && round.sessionId === sessionId && (disableNext || round.mode === mode))
    const roundMode = round?.mode
    const roundSeed = round?.seed
    const generated = useMemo(() => {
        if (!isReady || !roundMode || roundSeed === undefined) return null
        return generateDateQuestion(roundMode, t, createSeededRandom(roundSeed))
    }, [isReady, roundMode, roundSeed, t])
    const question = !isReady || !round
        ? null
        : reviewQuestions?.length ? reviewQuestions[round.index % reviewQuestions.length]! : generated
    const userInput = round?.input ?? ""
    const setUserInput = useCallback((input: string) => setRound(previous => previous ? ({ ...previous, input }) : previous), [])
    const [numberDisplay, setNumberDisplay] = useState({ sessionId, mode, visible: false })
    if (numberDisplay.sessionId !== sessionId || numberDisplay.mode !== mode) {
        setNumberDisplay({ sessionId, mode, visible: false })
    }
    const showNumbers = mode === "months" && numberDisplay.sessionId === sessionId && numberDisplay.mode === mode && numberDisplay.visible
    const setShowNumbers = useCallback((visible: boolean) => {
        setNumberDisplay({ sessionId, mode, visible: mode === "months" ? visible : false })
    }, [sessionId, mode])
    const inputRef = useRef<HTMLInputElement>(null)

    
    const {
        feedback,
        isCurrentQuestion,
        submitAnswer,
        skipQuestion
    } = useBaseGame({ sessionId, questionId: round?.id ?? 0, onSessionEvent, disabled: disableNext || !question })

    const showResult = Boolean(question) && feedback !== null
    const isCorrect = feedback === "correct"

    const generateNewQuestion = useCallback(() => {
        if (!isReady || !round || !isCurrentQuestion()) return
        setRound({ sessionId, mode, index: round.index + 1, id: round.id + 1, seed: createRandomSeed(), input: "" })
    }, [isReady, round, sessionId, mode, isCurrentQuestion])

    const handleSubmit = useCallback(() => {
        if (!question || showResult || disableNext || !userInput.trim()) return

        const normalize = (answer: string) => answer.toLowerCase().replace(/\s+/g, "")
        const userAnswer = normalize(userInput)
        const normalizedAnswer = normalize(question.answer)
        const normalizedRomaji = normalize(question.romaji)

        const correct = userAnswer === normalizedAnswer || userAnswer === normalizedRomaji

        if (submitAnswer(correct) && !correct) onQuestionMissed?.(question)
    }, [question, showResult, disableNext, userInput, submitAnswer, onQuestionMissed])

    const handleNext = useCallback(() => {
        if (!question || disableNext) return
        generateNewQuestion()
    }, [question, disableNext, generateNewQuestion])

    const handleSkip = useCallback(() => {
        if (!question || disableNext || !skipQuestion()) return
        onQuestionMissed?.(question)
        generateNewQuestion()
    }, [question, disableNext, skipQuestion, generateNewQuestion, onQuestionMissed])

    const handleDelete = useCallback(() => {
        if (!question || showResult || disableNext) return
        setUserInput(userInput.slice(0, -1))
    }, [question, showResult, disableNext, userInput, setUserInput])

    const handleClear = useCallback(() => {
        if (!question || showResult || disableNext) return
        setUserInput("")
    }, [question, showResult, disableNext, setUserInput])

    useKeyboardNavigation(
        {
            onEnter: showResult ? handleNext : handleSubmit,
            onBackspace: !showResult ? handleDelete : undefined,
            onEscape: !showResult ? handleClear : undefined,
        },
        !disableNext && Boolean(question)
    )

    return {
        
        question,
        userInput,
        setUserInput,
        showResult,
        isCorrect,
        showNumbers,
        setShowNumbers,
        inputRef,
        roundId: round?.id ?? 0,

        
        handleSubmit,
        handleSkip,
        generateNewQuestion: handleNext,
    }
}
