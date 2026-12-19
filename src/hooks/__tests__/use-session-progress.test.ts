import { describe, expect, it } from "bun:test"
import { act, renderHook } from "@testing-library/react"
import { useSessionProgress } from "../use-session-progress"

function renderSession(defaultTargetCount = 3, defaultPlayMode: "session" | "infinite" = "session") {
    return renderHook(() => useSessionProgress<string>({ defaultTargetCount, defaultPlayMode, basePoints: 1 }))
}

type Session = ReturnType<typeof renderSession>["result"]

function answer(result: Session, correct: boolean, question = "q") {
    act(() => {
        const { sessionId, lastQuestionId } = result.current
        result.current.handleSessionEvent({ type: "answer-submitted", sessionId, questionId: lastQuestionId + 1, correct })
        if (!correct) result.current.onQuestionMissed?.(question)
    })
}

function finishWithMisses(result: Session) {
    answer(result, true)
    answer(result, false, "missed-1")
    answer(result, false, "missed-2")
    expect(result.current.sessionComplete).toBe(true)
    expect(result.current.sessionSummaryProps.missedCount).toBe(2)
    act(() => result.current.sessionSummaryProps.onReview())
    expect(result.current.reviewing).toBe(true)
    expect(result.current.reviewQuestions).toEqual(["missed-1", "missed-2"])
}

describe("useSessionProgress pacing updates", () => {
    it("preserves progress for session target changes and session to infinite", () => {
        const { result } = renderSession(5)
        answer(result, true)
        answer(result, false, "missed-1")
        const { sessionId } = result.current

        act(() => result.current.updatePacing("session", 10))
        expect(result.current).toMatchObject({ sessionId, answeredCount: 2, correctCount: 1, score: 1, targetCount: 10, sessionComplete: false })
        expect(result.current.sessionSummaryProps.missedCount).toBe(1)

        act(() => result.current.updatePacing("infinite", 10))
        expect(result.current).toMatchObject({ sessionId, answeredCount: 2, correctCount: 1, playMode: "infinite", sessionComplete: false })
    })

    it("ends an active review and starts a fresh session on a target change", () => {
        const { result } = renderSession()
        finishWithMisses(result)
        const reviewSessionId = result.current.sessionId

        act(() => result.current.updatePacing("session", 20))
        expect(result.current.reviewing).toBe(false)
        expect(result.current.reviewQuestions).toBeUndefined()
        expect(result.current.sessionId).toBeGreaterThan(reviewSessionId)
        expect(result.current).toMatchObject({ playMode: "session", targetCount: 20, answeredCount: 0, score: 0, sessionComplete: false, settingsTargetCount: 20 })
    })

    it("ends an active review and starts a fresh session when switching to infinite", () => {
        const { result } = renderSession()
        finishWithMisses(result)
        const reviewSessionId = result.current.sessionId

        act(() => result.current.updatePacing("infinite", 3))
        expect(result.current.reviewing).toBe(false)
        expect(result.current.reviewQuestions).toBeUndefined()
        expect(result.current.sessionId).toBeGreaterThan(reviewSessionId)
        expect(result.current).toMatchObject({ playMode: "infinite", targetCount: 3, answeredCount: 0, sessionComplete: false })
    })

    it("starts a fresh session when switching from infinite to session", () => {
        const { result } = renderSession(3, "infinite")
        answer(result, true)
        answer(result, false)
        answer(result, true)
        answer(result, true)
        const { sessionId } = result.current

        act(() => result.current.updatePacing("session", 3))
        expect(result.current.sessionId).toBeGreaterThan(sessionId)
        expect(result.current).toMatchObject({ playMode: "session", targetCount: 3, answeredCount: 0, score: 0, sessionComplete: false, remainingQuestions: 3 })
    })

    it("accepts fresh question IDs starting at 1 after resuming a completed session via updatePacing", () => {
        const { result } = renderSession(2)
        const { sessionId } = result.current

        // Complete a 2-question session with 1-based question IDs
        act(() => result.current.handleSessionEvent({ type: "answer-submitted", sessionId, questionId: 1, correct: true }))
        act(() => result.current.handleSessionEvent({ type: "answer-submitted", sessionId, questionId: 2, correct: true }))
        expect(result.current).toMatchObject({ sessionId, answeredCount: 2, score: 2, sessionComplete: true })

        // Extend targetCount to 4: card remounts and emits questionId starting at 1 again
        act(() => result.current.updatePacing("session", 4))
        expect(result.current).toMatchObject({ sessionId, answeredCount: 2, targetCount: 4, sessionComplete: false })

        act(() => result.current.handleSessionEvent({ type: "answer-submitted", sessionId, questionId: 1, correct: true }))
        expect(result.current).toMatchObject({ sessionId, answeredCount: 3, score: 3, sessionComplete: false })

        // Duplicate and negative IDs from the remounted card are still rejected
        act(() => result.current.handleSessionEvent({ type: "answer-submitted", sessionId, questionId: 1, correct: true }))
        act(() => result.current.handleSessionEvent({ type: "answer-submitted", sessionId, questionId: -1, correct: true }))
        expect(result.current).toMatchObject({ sessionId, answeredCount: 3, score: 3, sessionComplete: false })

        // Second resumed question completes the extended session
        act(() => result.current.handleSessionEvent({ type: "question-skipped", sessionId, questionId: 2 }))
        expect(result.current).toMatchObject({ sessionId, answeredCount: 4, skippedCount: 1, score: 3, sessionComplete: true })

        // Extending again into infinite mode continues accepting 1-based IDs
        act(() => result.current.updatePacing("infinite", 4))
        expect(result.current).toMatchObject({ sessionId, answeredCount: 4, playMode: "infinite", sessionComplete: false })
        act(() => result.current.handleSessionEvent({ type: "answer-submitted", sessionId, questionId: 1, correct: true }))
        expect(result.current).toMatchObject({ sessionId, answeredCount: 5, score: 4 })
    })

    it("keeps updatePacing referentially stable across turns while reading the latest session state", () => {
        const { result } = renderSession(2)
        const initialUpdatePacing = result.current.updatePacing
        const { sessionId } = result.current

        answer(result, true)
        expect(result.current.updatePacing).toBe(initialUpdatePacing)

        answer(result, true)
        expect(result.current.sessionComplete).toBe(true)
        expect(result.current.updatePacing).toBe(initialUpdatePacing)

        // Calling the original stable reference still reads latest sessionComplete & lastQuestionId
        act(() => initialUpdatePacing("session", 4))
        expect(result.current).toMatchObject({ sessionId, answeredCount: 2, targetCount: 4, sessionComplete: false })

        act(() => result.current.handleSessionEvent({ type: "answer-submitted", sessionId, questionId: 1, correct: true }))
        expect(result.current).toMatchObject({ sessionId, answeredCount: 3, score: 3 })
    })
})
