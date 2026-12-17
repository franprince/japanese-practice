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
})
