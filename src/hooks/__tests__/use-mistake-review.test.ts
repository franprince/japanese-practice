import { act, renderHook } from "@testing-library/react"
import { describe, expect, it, mock } from "bun:test"
import { useMistakeReview } from "../use-mistake-review"
import { useSessionProgress } from "../use-session-progress"

type Question = { id: string; prompt: string }

const question = (id: string): Question => ({ id, prompt: `question ${id}` })

describe("useMistakeReview", () => {
  it("deduplicates missed questions using the supplied key", () => {
    const { result } = renderHook(() => useMistakeReview<Question>(1, item => item.id))
    const first = question("a")

    act(() => {
      result.current.onQuestionMissed(first)
      result.current.onQuestionMissed({ ...first, prompt: "same question" })
      result.current.onQuestionMissed(question("b"))
    })

    expect(result.current.missedQuestions).toEqual([first, question("b")])
  })

  it("returns null for an empty review and the recorded queue otherwise", () => {
    const { result } = renderHook(() => useMistakeReview<Question>(1, item => item.id))
    expect(result.current.beginReview()).toBeNull()

    const missed = question("a")
    act(() => result.current.onQuestionMissed(missed))
    expect(result.current.beginReview()).toEqual([missed])
  })

  it("exposes an empty queue for a new session", () => {
    const { result, rerender } = renderHook(({ sessionId }) => useMistakeReview<Question>(sessionId, item => item.id), { initialProps: { sessionId: 1 } })
    act(() => result.current.onQuestionMissed(question("old")))

    rerender({ sessionId: 2 })
    expect(result.current.missedQuestions).toEqual([])
    expect(result.current.beginReview()).toBeNull()
  })

  it("does not let a stale callback overwrite a newer session", () => {
    const { result, rerender } = renderHook(({ sessionId }) => useMistakeReview<Question>(sessionId, item => item.id), { initialProps: { sessionId: 1 } })
    const staleCallback = result.current.onQuestionMissed
    rerender({ sessionId: 2 })

    act(() => {
      result.current.onQuestionMissed(question("new"))
      staleCallback(question("stale"))
    })

    expect(result.current.missedQuestions).toEqual([question("new")])
  })

  it("stores and clears an active review", () => {
    const { result } = renderHook(() => useMistakeReview<Question>(1, item => item.id))
    const questions = [question("a"), question("b")]

    act(() => result.current.setReview({ questions, originalTarget: 10 }))
    expect(result.current.review).toEqual({ questions, originalTarget: 10 })

    act(() => result.current.clearReview())
    expect(result.current.review).toBeNull()
  })

  it("persists missed items in both session and infinite modes and removes mastered items during review", () => {
    const onPersistMissed = mock()
    const onPersistMastered = mock()
    const { result } = renderHook(() =>
      useSessionProgress<Question>({
        defaultPlayMode: "infinite",
        defaultTargetCount: 5,
        questionKey: item => item.id,
        onPersistMissed,
        onPersistMastered,
      }),
    )

    const q1 = question("inf-1")
    expect(result.current.onQuestionMissed).toBeDefined()
    expect(result.current.onQuestionCorrect).toBeUndefined()

    act(() => result.current.onQuestionMissed?.(q1))
    expect(onPersistMissed).toHaveBeenCalledWith(q1)

    act(() => result.current.startReviewWith([q1]))
    expect(result.current.reviewing).toBe(true)
    expect(result.current.reviewQuestions).toEqual([q1])
    expect(result.current.onQuestionCorrect).toBeDefined()

    act(() => result.current.onQuestionCorrect?.(q1))
    expect(onPersistMastered).toHaveBeenCalledWith(q1)
  })
})
