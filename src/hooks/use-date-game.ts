"use client"
import type { PracticeReviewProps } from "./use-mistake-review"

import { useState, useCallback, useRef, useMemo } from "react"
import { generateDateQuestion, type DateMode, type DateQuestion } from "@/lib/japanese/dates"
import { matchesJapaneseReading } from "@/lib/japanese/shared"
import { createRandomSeed, createSeededRandom } from "@/lib/core/random"
import { useBaseGame } from "./use-base-game"
import { useHydrated } from "./use-hydrated"
import type { GameSessionProps } from "@/lib/core/game-session"
import { useKeyboardNavigation } from "./use-keyboard-navigation"
import type { TranslationKey } from "@/lib/i18n/translations"

const INITIAL_DATE_SEED = 0x5e6f7a8b

export interface UseDateGameProps extends GameSessionProps, PracticeReviewProps<DateQuestion> {
    mode: DateMode
    disableNext?: boolean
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
    reviewQuestions,
    onQuestionMissed,
    t,
}: UseDateGameProps): UseDateGameReturn {
    const [round, setRound] = useState<{ sessionId: number; mode: DateMode; index: number; id: number; seed: number; input: string; fresh?: boolean }>(() => ({ sessionId, mode, index: 0, id: 1, seed: INITIAL_DATE_SEED, input: "", fresh: true }))
    if (round.sessionId !== sessionId || (!disableNext && round.mode !== mode)) {
        setRound({ sessionId, mode, index: 0, id: round.id + 1, seed: round.seed + 1, input: "", fresh: round.fresh })
    }
    const hydrated = useHydrated()
    if (hydrated && round.fresh) {
        setRound(previous => ({ ...previous, fresh: false, seed: previous.index === 0 && previous.input === "" ? createRandomSeed() : previous.seed }))
    }
    const generated = useMemo(() => generateDateQuestion(round.mode, t, createSeededRandom(round.seed)),
        [round.mode, t, round.seed])
    const question = reviewQuestions?.length ? reviewQuestions[round.index % reviewQuestions.length]! : generated
    const userInput = round.input
    const setUserInput = useCallback((input: string) => setRound(previous => ({ ...previous, input })), [])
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
    } = useBaseGame({ sessionId, questionId: round.id, onSessionEvent, disabled: disableNext })

    const showResult = feedback !== null
    const isCorrect = feedback === "correct"

    const generateNewQuestion = useCallback(() => {
        if (!isCurrentQuestion()) return
        setRound({ sessionId, mode, index: round.index + 1, id: round.id + 1, seed: createRandomSeed(), input: "" })
    }, [sessionId, mode, round.index, round.id, isCurrentQuestion])

    const handleSubmit = useCallback(() => {
        if (!question || showResult || disableNext || !userInput.trim()) return

        const acceptedForms = [
            question.answer,
            question.romaji,
            ...(question.altAnswers ?? []),
            ...(question.altRomaji ?? []),
        ]
        const correct = acceptedForms.some(expected => matchesJapaneseReading(userInput, expected))

        if (submitAnswer(correct) && !correct) onQuestionMissed?.(question)
    }, [question, showResult, disableNext, userInput, submitAnswer, onQuestionMissed])

    const handleNext = useCallback(() => {
        if (disableNext) return
        generateNewQuestion()
    }, [disableNext, generateNewQuestion])

    const handleSkip = useCallback(() => {
        if (disableNext || !skipQuestion()) return
        if (question) onQuestionMissed?.(question)
        generateNewQuestion()
    }, [disableNext, skipQuestion, generateNewQuestion, question, onQuestionMissed])

    const handleDelete = useCallback(() => {
        if (showResult || disableNext) return
        setUserInput(userInput.slice(0, -1))
    }, [showResult, disableNext, userInput, setUserInput])

    const handleClear = useCallback(() => {
        if (showResult || disableNext) return
        setUserInput("")
    }, [showResult, disableNext, setUserInput])

    useKeyboardNavigation(
        {
            onEnter: showResult ? handleNext : handleSubmit,
            onBackspace: !showResult ? handleDelete : undefined,
            onEscape: !showResult ? handleClear : undefined,
        },
        !disableNext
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
        roundId: round.id,

        
        handleSubmit,
        handleSkip,
        generateNewQuestion: handleNext,
    }
}
