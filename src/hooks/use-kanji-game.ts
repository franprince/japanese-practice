"use client"
import type { PracticeReviewProps } from "./use-mistake-review"

import { useState, useEffect, useCallback, useRef } from "react"
import { getRandomKanji, getRandomOptions, loadKanjiByLevels, type KanjiEntry, type KanjiDifficulty } from "@/lib/japanese/kanji"
import { useBaseGame } from "./use-base-game"
import { useHydrated } from "./use-hydrated"
import type { GameSessionProps } from "@/lib/core/game-session"
import { useKeyboardNavigation } from "./use-keyboard-navigation"

export interface InitialKanjiEasyData {
    entries: KanjiEntry[]
}

export interface UseKanjiGameProps extends GameSessionProps, PracticeReviewProps<KanjiEntry> {
    difficulty: KanjiDifficulty
    disableNext?: boolean
    paused?: boolean
    initialEasyData?: InitialKanjiEasyData
}

export interface UseKanjiGameReturn {
    
    error: boolean
    retry: () => void
    currentKanji: KanjiEntry | null
    options: KanjiEntry[]
    selectedOption: KanjiEntry | null
    isRevealed: boolean
    isCorrect: boolean

    
    handleOptionClick: (option: KanjiEntry) => void
    handleNext: () => void
    handleSkip: () => void
}

export function useKanjiGame({
    difficulty,
    sessionId,
    onSessionEvent,
    disableNext = false,
    paused = false,
    reviewQuestions,
    onQuestionMissed,
    onQuestionCorrect,
    initialEasyData,
}: UseKanjiGameProps): UseKanjiGameReturn {
    const hydrated = useHydrated()
    const canStart = hydrated && !paused
    const canUseInitial = Boolean(
        canStart &&
        initialEasyData?.entries.length &&
        difficulty === "easy" &&
        !reviewQuestions?.length
    )
    const [failed, setFailed] = useState(false)
    const [attempt, setAttempt] = useState(0)
    const retry = () => { setFailed(false); setAttempt(value => value + 1) }
    const [kanjiPool, setKanjiPool] = useState<{ difficulty: KanjiDifficulty; entries: KanjiEntry[] } | null>(null)
    const kanjiSet = kanjiPool?.difficulty === difficulty ? kanjiPool.entries : null
    const [loaded, setLoaded] = useState<{ sessionId: number; difficulty: KanjiDifficulty; id: number; attempt: number } | null>(null)
    const reviewIndex = useRef(0)
    const [currentKanji, setCurrentKanji] = useState<KanjiEntry | null>(null)
    const [options, setOptions] = useState<KanjiEntry[]>([])
    const [selectedOption, setSelectedOption] = useState<KanjiEntry | null>(null)

    const needsInitialEasy = canUseInitial && !disableNext && (
        !loaded || loaded.sessionId !== sessionId || loaded.difficulty !== difficulty || loaded.attempt !== attempt
    )
    if (needsInitialEasy) {
        const entries = initialEasyData!.entries
        const nextKanji = getRandomKanji(entries)
        setFailed(false)
        setKanjiPool({ difficulty: "easy", entries })
        setCurrentKanji(nextKanji)
        setOptions(getRandomOptions(entries, nextKanji, 3))
        setSelectedOption(null)
        setLoaded({ sessionId, difficulty: "easy", id: (loaded?.id ?? 0) + 1, attempt })
    }

    const ready = canStart && loaded?.sessionId === sessionId && loaded.difficulty === difficulty && loaded.attempt === attempt

    
    const {
        feedback,
        isCurrentQuestion,
        submitAnswer,
        skipQuestion
    } = useBaseGame({ sessionId, questionId: loaded?.id ?? 0, onSessionEvent, disabled: disableNext || !ready })

    const isRevealed = ready && feedback !== null
    const isCorrect = feedback === "correct"

    useEffect(() => {
        if (!canStart || disableNext || canUseInitial) return
        let active = true

        const source = difficulty === "easy" && initialEasyData?.entries.length
            ? Promise.resolve(initialEasyData.entries)
            : (() => {
                let levels: string[] = []
                switch (difficulty) {
                    case "easy":
                        levels = ["n5"]
                        break
                    case "medium":
                        levels = ["n5", "n4", "n3"]
                        break
                    case "hard":
                        levels = ["n5", "n4", "n3", "n2", "n1"]
                        break
                }
                return loadKanjiByLevels(levels).then(list => list.filter(k => k.reading))
            })()

        source
            .then(list => {
                if (!active) return
                if (!list.length) throw new Error("No kanji found")
                reviewIndex.current = 0
                const nextKanji = reviewQuestions?.[0] ?? getRandomKanji(list)
                setFailed(false)
                setKanjiPool({ difficulty, entries: list })
                setCurrentKanji(nextKanji)
                setOptions(getRandomOptions(list, nextKanji, 3))
                setSelectedOption(null)
                setLoaded(previous => ({ sessionId, difficulty, id: (previous?.id ?? 0) + 1, attempt }))
            })
            .catch((err) => {
                if (!active) return
                console.error("Failed to load kanji:", err)
                setFailed(true)
                setKanjiPool(null)
            })
        return () => { active = false }
    }, [canStart, canUseInitial, difficulty, sessionId, disableNext, reviewQuestions, attempt, initialEasyData])

    const loadNewKanji = useCallback(
        (exclude?: KanjiEntry | null) => {
            if (!kanjiSet?.length || !isCurrentQuestion()) return
            reviewIndex.current += 1
            const newKanji = reviewQuestions?.length ? reviewQuestions[reviewIndex.current % reviewQuestions.length]! : getRandomKanji(kanjiSet, exclude ?? undefined)
            setCurrentKanji(newKanji)
            setOptions(getRandomOptions(kanjiSet, newKanji, 3))
            setSelectedOption(null)
            setLoaded(previous => ({ sessionId, difficulty, id: (previous?.id ?? 0) + 1, attempt }))
        },
        [kanjiSet, isCurrentQuestion, sessionId, difficulty, reviewQuestions, attempt],
    )

    const handleSubmit = useCallback(
        (option?: KanjiEntry) => {
            const choice = option ?? selectedOption
            if (!choice || !currentKanji || disableNext || !ready) return

            const correct = choice.char === currentKanji.char
            if (submitAnswer(correct)) {
                setSelectedOption(choice)
                if (correct) onQuestionCorrect?.(currentKanji)
                else onQuestionMissed?.(currentKanji)
            }
        },
        [selectedOption, currentKanji, disableNext, ready, submitAnswer, onQuestionMissed, onQuestionCorrect],
    )

    const handleOptionClick = useCallback((option: KanjiEntry) => {
        if (isRevealed || disableNext || !ready || !kanjiSet?.length) return
        handleSubmit(option)
    }, [isRevealed, disableNext, ready, kanjiSet, handleSubmit])

    const handleNext = useCallback(() => {
        if (disableNext || !ready) return
        loadNewKanji(currentKanji)
    }, [loadNewKanji, currentKanji, disableNext, ready])

    const handleSkip = useCallback(() => {
        if (disableNext || !ready || !currentKanji || !skipQuestion()) return
        onQuestionMissed?.(currentKanji)
        loadNewKanji(currentKanji)
    }, [disableNext, ready, currentKanji, skipQuestion, onQuestionMissed, loadNewKanji])

    const handleDigit = useCallback((digit: string) => {
        if (isRevealed || disableNext || !ready) return
        const index = Number(digit) - 1
        if (index < 0 || index >= options.length) return
        const option = options[index]
        if (option) handleOptionClick(option)
    }, [isRevealed, disableNext, ready, options, handleOptionClick])

    useKeyboardNavigation(
        {
            onEnter: isRevealed && !disableNext ? handleNext : undefined,
            onDigit: !isRevealed && !disableNext && options.length > 0 ? handleDigit : undefined,
        },
        !disableNext && ready
    )

    return {
        
        error: failed, retry,
        currentKanji: ready && kanjiSet?.length ? currentKanji : null,
        options: ready && kanjiSet?.length ? options : [],
        selectedOption: ready ? selectedOption : null,
        isRevealed,
        isCorrect,

        
        handleOptionClick,
        handleNext,
        handleSkip,
    }
}
