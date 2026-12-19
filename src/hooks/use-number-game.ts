"use client"
import type { PracticeReviewProps } from "./use-mistake-review"

import { useState, useCallback, useMemo } from "react"
import {
    generateRandomNumber,
    arabicToJapanese,
    japaneseToArabic,
    difficultyRanges,
    getNumberReading,
    type Difficulty,
} from "@/lib/japanese/numbers"
import { createRandomSeed, createSeededRandom } from "@/lib/core/random"
import { useBaseGame } from "./use-base-game"
import { useHydrated } from "./use-hydrated"
import { useStoredPreference } from "./use-stored-preference"
import type { GameSessionProps } from "@/lib/core/game-session"
import { DEFAULT_LANG, type Language } from "@/lib/i18n/translations"
import { useKeyboardNavigation } from "./use-keyboard-navigation"

const INITIAL_NUMBER_SEED = 0x1a2b3c4d
export const NUMBERS_SHUFFLE_STORAGE_KEY = "numbers-shuffle-keys"

type StoredBoolean = "true" | "false"
const isStoredBoolean = (value: string | null): value is StoredBoolean =>
    value === "true" || value === "false"

const NUMBER_LOCALE: Record<Language, string> = {
    es: "es-ES",
    en: "en-US",
    ja: "ja-JP",
}

export interface UseNumberGameProps extends GameSessionProps, PracticeReviewProps<number> {
    difficulty: Difficulty
    mode: "arabicToKanji" | "kanjiToArabic"
    lang?: Language
    disableNext?: boolean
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
    correctAnswerHiragana: string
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
    lang = DEFAULT_LANG,
    sessionId,
    onSessionEvent,
    disableNext = false,
    reviewQuestions,
    onQuestionMissed,
}: UseNumberGameProps): UseNumberGameReturn {
    const isReady = true
    const [round, setRound] = useState<{ sessionId: number; difficulty: Difficulty; index: number; id: number; seed: number; input: string; fresh?: boolean }>(() => ({ sessionId, difficulty, index: 0, id: 1, seed: INITIAL_NUMBER_SEED, input: "", fresh: true }))
    if (round.sessionId !== sessionId || round.difficulty !== difficulty) {
        setRound({ sessionId, difficulty, index: 0, id: round.id + 1, seed: round.seed + 1, input: "", fresh: round.fresh })
    }
    const hydrated = useHydrated()
    if (hydrated && round.fresh) {
        setRound(previous => ({ ...previous, fresh: false, seed: previous.index === 0 && previous.input === "" ? createRandomSeed() : previous.seed }))
    }
    const currentNumber = useMemo(() => {
        if (reviewQuestions?.length) return reviewQuestions[round.index % reviewQuestions.length]!
        const range = difficultyRanges[round.difficulty]
        return generateRandomNumber(range.min, range.max, createSeededRandom(round.seed))
    }, [round.difficulty, round.seed, round.index, reviewQuestions])
    const userAnswer = round.input
    const setUserAnswer = useCallback((next: string | ((previous: string) => string)) => {
        setRound(previous => ({ ...previous, input: typeof next === "function" ? next(previous.input) : next }))
    }, [])
    const { feedback, submitAnswer, skipQuestion, isCurrentQuestion } = useBaseGame({
        sessionId, questionId: round.id, onSessionEvent, disabled: disableNext,
    })
    const showResult = feedback !== null
    const isCorrect = feedback === "correct"
    const generateNewNumber = useCallback(() => {
        if (!isCurrentQuestion()) return
        setRound({ sessionId, difficulty, index: round.index + 1, id: round.id + 1, seed: createRandomSeed(), input: "" })
    }, [sessionId, difficulty, round.index, round.id, isCurrentQuestion])

    const handleKeyPress = useCallback((key: string) => {
        if (showResult || disableNext) return
        setUserAnswer((prev) => prev + key)
    }, [showResult, disableNext, setUserAnswer])

    const handleDelete = useCallback(() => {
        if (showResult || disableNext) return
        setUserAnswer((prev) => prev.slice(0, -1))
    }, [showResult, disableNext, setUserAnswer])

    const handleClear = useCallback(() => {
        if (showResult || disableNext) return
        setUserAnswer("")
    }, [showResult, disableNext, setUserAnswer])

    const handleSubmit = useCallback(() => {
        if (showResult || !userAnswer || disableNext) return

        const userValue = mode === "arabicToKanji" ? japaneseToArabic(userAnswer) : Number(userAnswer)
        const correct = userValue === currentNumber

        if (submitAnswer(correct) && !correct) onQuestionMissed?.(currentNumber)
    }, [showResult, userAnswer, disableNext, mode, currentNumber, submitAnswer, onQuestionMissed])

    const handleNext = useCallback(() => {
        if (disableNext) return
        generateNewNumber()
    }, [disableNext, generateNewNumber])

    const handleSkip = useCallback(() => {
        if (disableNext || !skipQuestion()) return
        onQuestionMissed?.(currentNumber)
        generateNewNumber()
    }, [disableNext, skipQuestion, generateNewNumber, onQuestionMissed, currentNumber])

    useKeyboardNavigation(
        {
            onEnter: showResult ? handleNext : (userAnswer ? handleSubmit : undefined),
            onBackspace: !showResult ? handleDelete : undefined,
            onEscape: !showResult ? handleClear : undefined,
            onDigit: mode === "kanjiToArabic" && !showResult ? handleKeyPress : undefined,
        },
        !disableNext
    )

    const [storedShufflePreference, setStoredShufflePreference] = useStoredPreference<StoredBoolean>(
        NUMBERS_SHUFFLE_STORAGE_KEY,
        "true",
        isStoredBoolean
    )
    const setShufflePreference = useCallback(
        (checked: boolean) => setStoredShufflePreference(checked ? "true" : "false"),
        [setStoredShufflePreference]
    )
    const shuffleNumbers = mode === "arabicToKanji" ? storedShufflePreference === "true" : false

    const correctAnswerKanji = arabicToJapanese(currentNumber)
    const formattedNumber = currentNumber.toLocaleString(NUMBER_LOCALE[lang])
    const questionText = mode === "arabicToKanji" ? formattedNumber : correctAnswerKanji
    const correctAnswerDisplay = mode === "arabicToKanji" ? correctAnswerKanji : formattedNumber

    const { romaji: correctAnswerRomaji, hiragana: correctAnswerHiragana } = useMemo(
        () => getNumberReading(currentNumber),
        [currentNumber]
    )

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
        correctAnswerHiragana,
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
