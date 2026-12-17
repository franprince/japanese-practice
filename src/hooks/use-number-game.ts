"use client"
import type { PracticeReviewProps } from "./use-mistake-review"

import { useState, useCallback, useMemo } from "react"
import {
    generateRandomNumber,
    arabicToJapanese,
    japaneseToArabic,
    difficultyRanges,
    japaneseNumbers,
    type Difficulty,
} from "@/lib/japanese/numbers"
import { createRandomSeed, createSeededRandom } from "@/lib/core/random"
import { useBaseGame } from "./use-base-game"
import { useHydrated } from "./use-hydrated"
import type { GameSessionProps } from "@/lib/core/game-session"
import { useKeyboardNavigation } from "./use-keyboard-navigation"

export interface UseNumberGameProps extends GameSessionProps, PracticeReviewProps<number> {
    difficulty: Difficulty
    mode: "arabicToKanji" | "kanjiToArabic"
    disableNext?: boolean
    paused?: boolean
}

export interface UseNumberGameReturn {
    
    isReady: boolean
    currentNumber: number
    userAnswer: string
    showResult: boolean
    isCorrect: boolean
    shuffleNumbers: boolean
    setShuffleNumbers: (checked: boolean) => void
    correctAnswerKanji: string
    correctAnswerRomaji: string
    questionText: string
    correctAnswerDisplay: string

    
    handleKeyPress: (key: string) => void
    handleDelete: () => void
    handleClear: () => void
    handleSubmit: () => void
    handleNext: () => void
    handleSkip: () => void
}

export function useNumberGame({
    difficulty,
    mode,
    sessionId,
    onSessionEvent,
    disableNext = false,
    paused = false,
    reviewQuestions,
    onQuestionMissed,
}: UseNumberGameProps): UseNumberGameReturn {
    const hydrated = useHydrated()
    const canStart = hydrated && !paused
    const [round, setRound] = useState<{ sessionId: number; difficulty: Difficulty; index: number; id: number; seed: number; input: string } | null>(null)
    if (canStart && (!round || round.sessionId !== sessionId || round.difficulty !== difficulty)) {
        setRound({ sessionId, difficulty, index: 0, id: (round?.id ?? 0) + 1, seed: createRandomSeed(), input: "" })
    }
    const isReady = Boolean(canStart && round && round.sessionId === sessionId && round.difficulty === difficulty)
    const roundDifficulty = round?.difficulty
    const roundSeed = round?.seed
    const roundIndex = round?.index
    const currentNumber = useMemo(() => {
        if (!isReady || !roundDifficulty || roundSeed === undefined || roundIndex === undefined) return 0
        if (reviewQuestions?.length) return reviewQuestions[roundIndex % reviewQuestions.length]!
        const range = difficultyRanges[roundDifficulty]
        return generateRandomNumber(range.min, range.max, createSeededRandom(roundSeed))
    }, [isReady, roundDifficulty, roundSeed, roundIndex, reviewQuestions])
    const userAnswer = round?.input ?? ""
    const setUserAnswer = useCallback((next: string | ((previous: string) => string)) => {
        setRound(previous => previous ? ({ ...previous, input: typeof next === "function" ? next(previous.input) : next }) : previous)
    }, [])
    const { feedback, submitAnswer, skipQuestion, isCurrentQuestion } = useBaseGame({
        sessionId, questionId: round?.id ?? 0, onSessionEvent, disabled: disableNext || !isReady,
    })
    const showResult = isReady && feedback !== null
    const isCorrect = feedback === "correct"
    const generateNewNumber = useCallback(() => {
        if (!isReady || !round || !isCurrentQuestion()) return
        setRound({ sessionId, difficulty, index: round.index + 1, id: round.id + 1, seed: createRandomSeed(), input: "" })
    }, [isReady, round, sessionId, difficulty, isCurrentQuestion])

    const handleKeyPress = useCallback((key: string) => {
        if (!isReady || showResult || disableNext) return
        setUserAnswer((prev) => prev + key)
    }, [isReady, showResult, disableNext, setUserAnswer])

    const handleDelete = useCallback(() => {
        if (!isReady || showResult || disableNext) return
        setUserAnswer((prev) => prev.slice(0, -1))
    }, [isReady, showResult, disableNext, setUserAnswer])

    const handleClear = useCallback(() => {
        if (!isReady || showResult || disableNext) return
        setUserAnswer("")
    }, [isReady, showResult, disableNext, setUserAnswer])

    const handleSubmit = useCallback(() => {
        if (!isReady || showResult || !userAnswer || disableNext) return

        const userValue = mode === "arabicToKanji" ? japaneseToArabic(userAnswer) : Number(userAnswer)
        const correct = userValue === currentNumber

        if (submitAnswer(correct) && !correct) onQuestionMissed?.(currentNumber)
    }, [isReady, showResult, userAnswer, disableNext, mode, currentNumber, submitAnswer, onQuestionMissed])

    const handleNext = useCallback(() => {
        if (!isReady || disableNext) return
        generateNewNumber()
    }, [isReady, disableNext, generateNewNumber])

    const handleSkip = useCallback(() => {
        if (!isReady || disableNext || !skipQuestion()) return
        onQuestionMissed?.(currentNumber)
        generateNewNumber()
    }, [isReady, disableNext, skipQuestion, generateNewNumber, onQuestionMissed, currentNumber])

    useKeyboardNavigation(
        {
            onEnter: showResult ? handleNext : (userAnswer ? handleSubmit : undefined),
            onBackspace: !showResult ? handleDelete : undefined,
            onEscape: !showResult ? handleClear : undefined,
            onDigit: mode === "kanjiToArabic" && !showResult ? handleKeyPress : undefined,
        },
        !disableNext && isReady
    )

    const [shufflePreference, setShufflePreference] = useState(true)
    const shuffleNumbers = mode === "arabicToKanji" ? shufflePreference : false

    const correctAnswerKanji = isReady ? arabicToJapanese(currentNumber) : ""
    const formattedNumber = isReady ? currentNumber.toLocaleString("en-US") : ""
    const questionText = isReady ? (mode === "arabicToKanji" ? formattedNumber : correctAnswerKanji) : ""
    const correctAnswerDisplay = isReady ? (mode === "arabicToKanji" ? correctAnswerKanji : formattedNumber) : ""

    const correctAnswerRomaji = useMemo(() => {
        const toRomaji = (jp: string) =>
            jp
                .split("")
                .map((char) => japaneseNumbers[char as keyof typeof japaneseNumbers]?.reading ?? char)
                .join(" ")
        return toRomaji(correctAnswerKanji)
    }, [correctAnswerKanji])

    return {
        
        isReady,
        currentNumber,
        userAnswer,
        showResult,
        isCorrect,
        shuffleNumbers,
        setShuffleNumbers: setShufflePreference,
        correctAnswerKanji,
        correctAnswerRomaji,
        questionText,
        correctAnswerDisplay,

        
        handleKeyPress,
        handleDelete,
        handleClear,
        handleSubmit,
        handleNext,
        handleSkip,
    }
}
