"use client"
import type { PracticeReviewProps } from "./use-mistake-review"
import type { WordQuestion } from "@/lib/japanese/words"

import { useState, useEffect, useRef, useCallback, useTransition, useMemo, useLayoutEffect } from "react"
import type { JapaneseWord, WordFilter } from "@/lib/japanese/words"
import { loadWordQuestion, evaluateWordAnswer } from "@/lib/japanese/words"
import { normalizeLang, subscribeWordsetUpdates } from "@/lib/japanese/wordsets"
import type { ErrorDetectionResult } from "@/types/japanese"
import type { GameMode, WordsGameType } from "@/types/game"
import type { GameSessionProps } from "@/lib/core/game-session"
import type { Language } from "@/lib/i18n/translations"
import { useBaseGame } from "./use-base-game"
import { useHydrated } from "./use-hydrated"
import { useKeyboardNavigation } from "./use-keyboard-navigation"
import { shuffleArray } from "@/lib/core/random"

const GUESS_FALLBACKS = ["a", "i", "u", "e", "o", "ka", "ki", "ku", "ke", "ko", "sa", "shi", "su", "ta", "na", "ha", "ma", "ya", "ra", "wa"]

function buildReviewGuessOptions(word: JapaneseWord, reviewQuestions?: readonly WordQuestion[]): string[] {
    const distractors: string[] = []
    if (reviewQuestions) {
        for (const q of reviewQuestions) {
            const candidate = q.word?.romaji
            if (candidate && candidate !== word.romaji && !distractors.includes(candidate)) {
                distractors.push(candidate)
                if (distractors.length === 2) break
            }
        }
    }
    for (const fallback of GUESS_FALLBACKS) {
        if (distractors.length >= 2) break
        if (fallback !== word.romaji && !distractors.includes(fallback)) {
            distractors.push(fallback)
        }
    }
    return shuffleArray([word.romaji, ...distractors])
}

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect

export interface UseWordGameProps extends GameSessionProps, PracticeReviewProps<WordQuestion> {
    mode: GameMode
    filter: WordFilter
    gameType: WordsGameType
    disableNext: boolean
    paused?: boolean
    suppressFocus: boolean
    lang: Language
    onIncorrectCharsChange?: (chars: Map<string, { count: number; romaji: string }>) => void
}

export interface UseWordGameReturn {
    
    currentWord: JapaneseWord | null
    userInput: string
    setUserInput: (value: string) => void
    feedback: "correct" | "incorrect" | null
    noWordsAvailable: boolean
    loadError: boolean
    isLoading: boolean
    displayRomaji: string
    errorDetails: ErrorDetectionResult | null
    incorrectChars: Map<string, { count: number; romaji: string }>
    inputRef: React.RefObject<HTMLInputElement | null>
    options: string[] | null
    selectedOption: string | null
    roundId: number | null

    

    
    checkAnswer: (value?: string) => void
    skipWord: () => void
    loadNewWord: () => Promise<void>
}

// React owns the local round and admits results; domain helpers only return data.
export function useWordGame({
    mode,
    filter,
    gameType,
    disableNext,
    paused = false,
    suppressFocus,
    lang,
    sessionId,
    onSessionEvent,
    onIncorrectCharsChange,
    reviewQuestions,
    onQuestionMissed,
    onQuestionCorrect,
}: UseWordGameProps): UseWordGameReturn {
    const hydrated = useHydrated()
    const canStart = hydrated && !paused
    const datasetLang = normalizeLang(lang)
    const filterKey = JSON.stringify({ ...filter, selectedGroups: [...filter.selectedGroups].sort() })
    const stableFilter = useMemo<WordFilter>(() => JSON.parse(filterKey), [filterKey])
    const baseConfigKey = JSON.stringify([mode, gameType, sessionId, filterKey])

    const [currentWord, setCurrentWord] = useState<JapaneseWord | null>(null)
    const [userInput, setUserInput] = useState("")
    const [options, setOptions] = useState<string[] | null>(null)
    const [selectedOption, setSelectedOption] = useState<string | null>(null)
    const [noWordsAvailable, setNoWordsAvailable] = useState(false)
    const [loadError, setLoadError] = useState(false)
    const [pending, setPending] = useState(false)
    const [activeDatasetLang, setActiveDatasetLang] = useState(datasetLang)
    const [loaded, setLoaded] = useState<{ configKey: string; baseConfigKey: string; sessionId: number; questionId: number } | null>(null)
    const loadedRef = useRef(loaded)
    const shouldSyncDatasetLang = activeDatasetLang !== datasetLang && (
        !loaded || loaded.baseConfigKey !== baseConfigKey || loadError || noWordsAvailable
    )
    if (shouldSyncDatasetLang) {
        setActiveDatasetLang(datasetLang)
    }
    const effectiveDatasetLang = shouldSyncDatasetLang ? datasetLang : activeDatasetLang
    const configKey = JSON.stringify([mode, gameType, effectiveDatasetLang, sessionId, filterKey])
    const isLoading = !canStart || pending || !loaded || (!disableNext && loaded.configKey !== configKey)
    const generation = useRef<string | null>(configKey)
    useIsomorphicLayoutEffect(() => {
        generation.current = configKey
        return () => { generation.current = null }
    }, [configKey])
    const [displayRomaji, setDisplayRomaji] = useState("")
    const [errorDetails, setErrorDetails] = useState<ErrorDetectionResult | null>(null)
    const [incorrectChars, setIncorrectChars] = useState<Map<string, { count: number; romaji: string }>>(new Map())
    const inputRef = useRef<HTMLInputElement>(null)

    
    const [, startTransition] = useTransition()

    // Guards against an in-flight loadNewWord() call applying its (now
    // stale) result after a later call has already started/finished —
    // e.g. double-clicking Next or holding Enter.
    const reviewCursor = useRef({ sessionId, index: 0 })
    const requestIdRef = useRef(0)
    const requestInFlightRef = useRef(false)
    const validationRequestRef = useRef<number | null>(null)
    const diagnosticsSessionRef = useRef(sessionId)

    const {
        feedback,
        submitAnswer,
        skipQuestion
    } = useBaseGame({ sessionId, questionId: loaded?.questionId ?? 0, onSessionEvent, disabled: disableNext || isLoading })

    

    
    const generateWord = useCallback(async () => {
        if (generation.current !== configKey) return
        const requestId = ++requestIdRef.current
        requestInFlightRef.current = true
        validationRequestRef.current = null
        const index = reviewCursor.current.sessionId === sessionId ? reviewCursor.current.index : 0
        const question = reviewQuestions?.length ? reviewQuestions[index % reviewQuestions.length]! : await loadWordQuestion({
            mode, gameType, filter: stableFilter, lang: effectiveDatasetLang,
        })
        const { word, options: rawOptions } = question
        const nextOptions = gameType === "guess" && word && rawOptions === null && reviewQuestions?.length
            ? buildReviewGuessOptions(word, reviewQuestions)
            : rawOptions
        if ("error" in question) console.error("Failed to load word:", question.error)

        // A newer loadNewWord() call has already superseded this one —
        // discard this (stale) result instead of overwriting newer state.
        if (requestId !== requestIdRef.current || generation.current !== configKey) return
        reviewCursor.current = { sessionId, index: index + 1 }
        requestInFlightRef.current = false
        setPending(false)
        const nextLoaded = { configKey, baseConfigKey, sessionId, questionId: requestId }
        loadedRef.current = nextLoaded
        setLoaded(nextLoaded)
        if (diagnosticsSessionRef.current !== sessionId) {
            diagnosticsSessionRef.current = sessionId
            setIncorrectChars(new Map())
        }
        setUserInput("")
        setSelectedOption(null)
        setErrorDetails(null)

        const hasLoadError = "error" in question || (gameType === "guess" && word !== null && nextOptions === null)
        if (hasLoadError) {
            setLoadError(true)
            setNoWordsAvailable(false)
            setCurrentWord(null)
            setDisplayRomaji("")
            setOptions(null)
        } else if (word) {
            setLoadError(false)
            setCurrentWord(word)
            setDisplayRomaji(word.romaji)
            setNoWordsAvailable(false)
            setOptions(nextOptions)
        } else {
            setLoadError(false)
            setCurrentWord(null)
            setDisplayRomaji("")
            setNoWordsAvailable(true)
            setOptions(null)
        }

    }, [mode, stableFilter, effectiveDatasetLang, gameType, sessionId, baseConfigKey, configKey, reviewQuestions, setUserInput])

    const loadNewWord = useCallback(async () => {
        if (disableNext || generation.current !== configKey) return
        setLoadError(false)
        setPending(true)
        if (activeDatasetLang !== datasetLang) {
            setActiveDatasetLang(datasetLang)
            return
        }
        await generateWord()
    }, [disableNext, configKey, activeDatasetLang, datasetLang, generateWord])

    const checkAnswer = useCallback(async (value?: string | React.MouseEvent) => {
        const answerToTest = (typeof value === "string" ? value : userInput).trim()
        if (!currentWord || !answerToTest || feedback !== null || disableNext || isLoading) return
        const requestId = requestIdRef.current
        if (validationRequestRef.current === requestId) return
        validationRequestRef.current = requestId

        const evaluation = evaluateWordAnswer(currentWord, answerToTest, gameType)
        const outcome = evaluation instanceof Promise ? await evaluation : evaluation
        const { isCorrect, errorDetails: detectionResult, diagnosticError } = outcome
        if ("diagnosticError" in outcome) console.error("Validation error:", diagnosticError)

        // A skip, new question, restart or unmount invalidates this result.
        if (requestId !== requestIdRef.current || !submitAnswer(isCorrect)) return
        if (gameType === "guess") setSelectedOption(answerToTest)
        if (isCorrect) onQuestionCorrect?.({ word: currentWord, options })
        else onQuestionMissed?.({ word: currentWord, options })
        setDisplayRomaji(currentWord.romaji.toLowerCase().trim())
        if (isCorrect) {
            setErrorDetails(null)
        } else if (detectionResult) {
            const result = detectionResult
            startTransition(() => {
                setErrorDetails(result)
                setIncorrectChars((prev) => {
                    const newMap = new Map(prev)
                    for (const char of result.characters) {
                        if (!char.isCorrect) {
                            const existing = newMap.get(char.kana)
                            newMap.set(char.kana, {
                                count: (existing?.count || 0) + 1,
                                romaji: existing?.romaji || char.expectedRomaji[0] || "",
                            })
                        }
                    }
                    return newMap
                })
            })
        }
    }, [currentWord, userInput, feedback, disableNext, isLoading, submitAnswer, startTransition, gameType, onQuestionMissed, onQuestionCorrect, options])

    const skipWord = useCallback(() => {
        if (!currentWord || isLoading || !skipQuestion()) return
        onQuestionMissed?.({ word: currentWord, options })
        setDisplayRomaji(currentWord.romaji)
    }, [currentWord, isLoading, skipQuestion, onQuestionMissed, options])

    
    const handleClear = useCallback(() => {
        if (feedback !== null || disableNext || isLoading) return
        setUserInput("")
    }, [feedback, disableNext, isLoading, setUserInput])

    const handleDigit = useCallback((digit: string) => {
        if (gameType !== "guess" || feedback !== null || !options) return
        const index = Number(digit) - 1
        if (index < 0 || index >= options.length) return
        const option = options[index]
        if (!option) return
        setUserInput(option)
        void checkAnswer(option)
    }, [gameType, feedback, options, checkAnswer, setUserInput])

    useKeyboardNavigation(
        {
            onEnter: feedback !== null
                ? () => { void loadNewWord() }
                : (gameType !== "guess" && userInput.trim() ? () => { void checkAnswer() } : undefined),
            onEscape: gameType !== "guess" && feedback === null ? handleClear : undefined,
            onDigit: gameType === "guess" && feedback === null && options?.length ? handleDigit : undefined,
        },
        !disableNext && !isLoading && !suppressFocus
    )

    
    useEffect(() => {
        if (!canStart || disableNext) return
        if (!requestInFlightRef.current && loadedRef.current?.configKey === configKey) {
            return
        }
        void generateWord()
        return () => { requestIdRef.current += 1 }
    }, [canStart, generateWord, disableNext, configKey])

    useEffect(() => {
        if (!canStart || !noWordsAvailable || disableNext) return
        return subscribeWordsetUpdates(event => {
            if (event.type === "tier-upgraded" && event.lang === effectiveDatasetLang) void generateWord()
        })
    }, [canStart, noWordsAvailable, disableNext, effectiveDatasetLang, generateWord])

    
    const visibleIncorrectChars = useMemo(() => loaded?.sessionId === sessionId ? incorrectChars : new Map<string, { count: number; romaji: string }>(), [loaded?.sessionId, sessionId, incorrectChars])
    useEffect(() => {
        onIncorrectCharsChange?.(visibleIncorrectChars)
    }, [visibleIncorrectChars, onIncorrectCharsChange])

    return {
        
        currentWord,
        userInput: loaded?.sessionId === sessionId ? userInput : "",
        setUserInput,
        feedback,
        noWordsAvailable,
        loadError: isLoading ? false : loadError,
        isLoading,
        displayRomaji,
        errorDetails: loaded?.sessionId === sessionId ? errorDetails : null,
        incorrectChars: visibleIncorrectChars,
        inputRef,
        options,
        selectedOption: loaded?.sessionId === sessionId ? selectedOption : null,
        roundId: loaded?.questionId ?? null,

        

        
        checkAnswer,
        skipWord,
        loadNewWord,
    }
}
