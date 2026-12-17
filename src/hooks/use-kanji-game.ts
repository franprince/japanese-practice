"use client"
import type { PracticeReviewProps } from "./use-mistake-review"

import { useState, useEffect, useCallback, useRef } from "react"
import { getRandomKanji, getRandomOptions, loadKanjiByLevels, seedKanjiMemoryCache, type KanjiEntry, type KanjiDifficulty } from "@/lib/japanese/kanji"
import { useBaseGame } from "./use-base-game"
import { useHydrated } from "./use-hydrated"
import type { GameSessionProps } from "@/lib/core/game-session"
import { useKeyboardNavigation } from "./use-keyboard-navigation"

export interface InitialKanjiEasyData {
    entries: KanjiEntry[]
    question: {
        currentKanji: KanjiEntry
        options: KanjiEntry[]
    }
}

export interface UseKanjiGameProps extends GameSessionProps, PracticeReviewProps<KanjiEntry> {
    difficulty: KanjiDifficulty
    disableNext?: boolean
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
    reviewQuestions,
    onQuestionMissed,
    onQuestionCorrect,
    initialEasyData,
}: UseKanjiGameProps): UseKanjiGameReturn {
    const canUseInitial = Boolean(
        initialEasyData?.entries.length &&
        difficulty === "easy" &&
        !reviewQuestions?.length
    )
    const [failed, setFailed] = useState(false)
    const [attempt, setAttempt] = useState(0)
    const retry = () => { setFailed(false); setAttempt(value => value + 1) }
    const [kanjiPool, setKanjiPool] = useState<{ difficulty: KanjiDifficulty; entries: KanjiEntry[] } | null>(() =>
        canUseInitial ? { difficulty: "easy", entries: initialEasyData!.entries } : null,
    )
    const kanjiSet = kanjiPool?.difficulty === difficulty ? kanjiPool.entries : null
    const [loaded, setLoaded] = useState<{ sessionId: number; difficulty: KanjiDifficulty; id: number } | null>(() =>
        canUseInitial ? { sessionId, difficulty: "easy", id: 1 } : null,
    )
    const request = useRef(canUseInitial ? 1 : 0)
    const initialLoadKeyRef = useRef<string | null>(canUseInitial ? `${sessionId}:${difficulty}:0` : null)
    const reviewIndex = useRef(0)
    const ready = loaded?.sessionId === sessionId && loaded.difficulty === difficulty
    const [currentKanji, setCurrentKanji] = useState<KanjiEntry | null>(() =>
        canUseInitial ? initialEasyData!.question.currentKanji : null,
    )
    const [options, setOptions] = useState<KanjiEntry[]>(() =>
        canUseInitial ? initialEasyData!.question.options : [],
    )
    const [selectedOption, setSelectedOption] = useState<KanjiEntry | null>(null)
    const hydrated = useHydrated()
    const [showingServerQuestion, setShowingServerQuestion] = useState(canUseInitial)
    if (hydrated && showingServerQuestion) {
        setShowingServerQuestion(false)
        const entries = initialEasyData?.entries
        if (entries?.length && ready && loaded?.id === 1 && selectedOption === null && currentKanji === initialEasyData?.question.currentKanji) {
            const nextKanji = getRandomKanji(entries, currentKanji)
            setCurrentKanji(nextKanji)
            setOptions(getRandomOptions(entries, nextKanji, 3))
        }
    }

    
    const {
        feedback,
        isCurrentQuestion,
        submitAnswer,
        skipQuestion
    } = useBaseGame({ sessionId, questionId: loaded?.id ?? 0, onSessionEvent, disabled: disableNext || !ready })

    const isRevealed = ready && feedback !== null
    const isCorrect = feedback === "correct"

    useEffect(() => {
        if (initialEasyData?.entries.length) {
            seedKanjiMemoryCache("n5", initialEasyData.entries)
        }
        if (disableNext) return
        const loadKey = `${sessionId}:${difficulty}:${attempt}`
        if (initialLoadKeyRef.current === loadKey && !reviewQuestions?.length) {
            return
        }
        initialLoadKeyRef.current = null
        const id = ++request.current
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
                setLoaded({ sessionId, difficulty, id })
            })
            .catch((err) => {
                if (!active) return
                console.error("Failed to load kanji:", err)
                setFailed(true)
                setKanjiPool(null)
            })
        return () => { active = false }
    }, [difficulty, sessionId, disableNext, reviewQuestions, attempt, initialEasyData])

    const loadNewKanji = useCallback(
        (exclude?: KanjiEntry | null) => {
            if (!kanjiSet?.length || !isCurrentQuestion()) return
            reviewIndex.current += 1
            const newKanji = reviewQuestions?.length ? reviewQuestions[reviewIndex.current % reviewQuestions.length]! : getRandomKanji(kanjiSet, exclude ?? undefined)
            setCurrentKanji(newKanji)
            setOptions(getRandomOptions(kanjiSet, newKanji, 3))
            setSelectedOption(null)
            setLoaded({ sessionId, difficulty, id: ++request.current })
        },
        [kanjiSet, isCurrentQuestion, sessionId, difficulty, reviewQuestions],
    )

    const handleSubmit = useCallback(
        (option?: KanjiEntry) => {
            const choice = option ?? selectedOption
            if (!choice || !currentKanji || disableNext) return

            const correct = choice.char === currentKanji.char
            if (submitAnswer(correct)) {
                setSelectedOption(choice)
                if (correct) onQuestionCorrect?.(currentKanji)
                else onQuestionMissed?.(currentKanji)
            }
        },
        [selectedOption, currentKanji, disableNext, submitAnswer, onQuestionMissed, onQuestionCorrect],
    )

    const handleOptionClick = useCallback((option: KanjiEntry) => {
        if (isRevealed || disableNext || !kanjiSet?.length) return
        handleSubmit(option)
    }, [isRevealed, disableNext, kanjiSet, handleSubmit])

    const handleNext = useCallback(() => {
        if (disableNext) return
        loadNewKanji(currentKanji)
    }, [loadNewKanji, currentKanji, disableNext])

    const handleSkip = useCallback(() => {
        if (disableNext || !currentKanji || !skipQuestion()) return
        onQuestionMissed?.(currentKanji)
        loadNewKanji(currentKanji)
    }, [disableNext, currentKanji, skipQuestion, onQuestionMissed, loadNewKanji])

    const handleDigit = useCallback((digit: string) => {
        if (isRevealed || disableNext) return
        const index = Number(digit) - 1
        if (index < 0 || index >= options.length) return
        const option = options[index]
        if (option) handleOptionClick(option)
    }, [isRevealed, disableNext, options, handleOptionClick])

    useKeyboardNavigation(
        {
            onEnter: isRevealed && !disableNext ? handleNext : undefined,
            onDigit: !isRevealed && !disableNext && options.length > 0 ? handleDigit : undefined,
        },
        !disableNext
    )

    return {
        
        error: failed, retry,
        currentKanji: ready && kanjiSet?.length ? currentKanji : null,
        options,
        selectedOption: ready ? selectedOption : null,
        isRevealed,
        isCorrect,

        
        handleOptionClick,
        handleNext,
        handleSkip,
    }
}
