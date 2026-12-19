import { useMistakeReview, type ReviewSessionSource } from "./use-mistake-review"
import { useCallback, useEffect, useReducer, useRef, useState } from "react"
import type { TranslationKey } from "@/lib/i18n"
import { createSession, pacingChangeRestartsSession, sessionReducer, type PlayMode, type SessionOutcomeEvent } from "@/lib/core/game-session"

export type { PlayMode } from "@/lib/core/game-session"

type SessionProgressOptions<Question> = {
    defaultPlayMode?: PlayMode
    questionKey?: (question: Question) => string
    defaultTargetCount?: number
    basePoints?: number
    t?: (key: TranslationKey) => string
    onPersistMissed?: (question: Question) => void
    onPersistMastered?: (question: Question) => void
}

export function useSessionProgress<Question = never>({
    defaultTargetCount = 10,
    defaultPlayMode = "session",
    basePoints = 10,
    t,
    questionKey,
    onPersistMissed,
    onPersistMastered,
}: SessionProgressOptions<Question> = {}) {
    const [state, dispatch] = useReducer(sessionReducer, { targetCount: defaultTargetCount, playMode: defaultPlayMode, basePoints }, createSession)
    const [syncedDefaults, setSyncedDefaults] = useState({ targetCount: defaultTargetCount, playMode: defaultPlayMode })
    if (syncedDefaults.targetCount !== defaultTargetCount || syncedDefaults.playMode !== defaultPlayMode) {
        setSyncedDefaults({ targetCount: defaultTargetCount, playMode: defaultPlayMode })
        if (state.answeredCount === 0 && (state.targetCount !== defaultTargetCount || state.playMode !== defaultPlayMode)) {
            dispatch({ type: "session-restarted", playMode: defaultPlayMode, targetCount: defaultTargetCount })
        }
    }
    const { answeredCount, correctCount, skippedCount, playMode, targetCount } = state
    const questionIdOffsetRef = useRef(0)
    const handleSessionEvent = useCallback((event: SessionOutcomeEvent) => {
        const offset = questionIdOffsetRef.current
        const questionId = offset > 0 && Number.isSafeInteger(event.questionId) && event.questionId >= 0
            ? event.questionId + offset
            : event.questionId
        dispatch({ ...event, questionId })
    }, [])
    const review = useMistakeReview<Question>(state.sessionId, questionKey, { onPersistMissed, onPersistMastered })
    const { clearReview, setReview } = review
    const reviewing = !!review.review
    const originalTarget = review.review?.originalTarget
    const latestSessionRef = useRef({ state, reviewing })
    useEffect(() => {
        latestSessionRef.current = { state, reviewing }
    }, [state, reviewing])
    const resetSession = useCallback((playMode?: PlayMode, targetCount?: number) => {
        questionIdOffsetRef.current = 0
        clearReview()
        dispatch({ type: "session-restarted", playMode, targetCount: targetCount ?? originalTarget })
    }, [clearReview, originalTarget])
    const updatePacing = useCallback((nextPlayMode?: PlayMode, nextTargetCount?: number) => {
        const { state: currentState, reviewing: isReviewing } = latestSessionRef.current
        if (pacingChangeRestartsSession({ reviewing: isReviewing, playMode: currentState.playMode }, nextPlayMode)) {
            resetSession(nextPlayMode, nextTargetCount)
            return
        }
        const resolvedPlayMode = nextPlayMode ?? currentState.playMode
        const resolvedTargetCount = nextTargetCount ?? currentState.targetCount
        const validTargetCount = Number.isSafeInteger(resolvedTargetCount) && resolvedTargetCount > 0
        const willBeComplete = resolvedPlayMode === "session" && currentState.answeredCount >= resolvedTargetCount
        if (currentState.sessionComplete && validTargetCount && !willBeComplete) {
            questionIdOffsetRef.current = Math.max(0, currentState.lastQuestionId + 1)
        }
        dispatch({ type: "pacing-updated", playMode: nextPlayMode, targetCount: nextTargetCount })
    }, [resetSession])
    const setPlayMode = useCallback((playMode: PlayMode) => updatePacing(playMode), [updatePacing])
    const setTargetCount = useCallback((targetCount: number) => updatePacing(undefined, targetCount), [updatePacing])
    const accuracy = answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0
    const submittedCount = answeredCount - skippedCount
    const answerAccuracy = submittedCount > 0 ? Math.round((correctCount / submittedCount) * 100) : 100
    const remainingQuestions = playMode === "session" ? Math.max(targetCount - answeredCount, 0) : undefined
    const translate = (key: TranslationKey) => t ? t(key) : key
    const remainingLabel = playMode === "session"
        ? translate("roundsLeft").replace("{count}", String(remainingQuestions))
        : null
    const startReviewWith = useCallback((questions: readonly Question[], source: ReviewSessionSource = "deck") => {
        if (!questions.length) return
        questionIdOffsetRef.current = 0
        setReview({ questions: [...questions], originalTarget: originalTarget ?? targetCount, source })
        dispatch({ type: "session-restarted", playMode: "session", targetCount: questions.length })
    }, [setReview, originalTarget, targetCount])
    const startReview = () => {
        const questions = review.beginReview()
        if (!questions) return
        startReviewWith(questions, "mistakes")
    }
    const sessionSummaryProps = {
        missedCount: review.missedQuestions.length,
        onReview: startReview,
        title: translate("sessionCompleteTitle"),
        targetLabel: translate("sessionTargetLabel"),
        accuracyLabel: translate("sessionAccuracyLabel"),
        targetCount, accuracy,
        restartLabel: translate("sessionRestart"),
        switchLabel: translate("sessionSwitchToInfinite"),
    }
    return {
        ...state,
        reviewQuestions: review.review?.questions,
        onQuestionMissed: playMode === "session" || onPersistMissed ? review.onQuestionMissed : undefined,
        onQuestionCorrect: review.review && onPersistMastered ? review.onQuestionCorrect : undefined,
        reviewing,
        reviewSource: review.review?.source,
        settingsTargetCount: review.review?.originalTarget ?? targetCount,
        accuracy, submittedCount, answerAccuracy, remainingQuestions,
        remainingLabel, sessionSummaryProps,
        handleSessionEvent, resetSession, updatePacing, setTargetCount, setPlayMode, startReviewWith,
    }
}
