import { useCallback, useState } from "react"

export interface PracticeReviewProps<Question> {
  reviewQuestions?: readonly Question[]
  onQuestionMissed?: (question: Question) => void
  onQuestionCorrect?: (question: Question) => void
}

export interface MistakeReviewPersistence<Question> {
  onPersistMissed?: (question: Question) => void
  onPersistMastered?: (question: Question) => void
}

export type ReviewSessionSource = "mistakes" | "deck"

// Questions stay typed and local to their feature; scoring remains in the session reducer.
const serialize = (value: unknown) => JSON.stringify(value)
export function useMistakeReview<Question>(
  sessionId: number,
  questionKey: (question: Question) => string = serialize,
  persistence?: MistakeReviewPersistence<Question>,
) {
  const [missed, setMissed] = useState<{ sessionId: number; items: Question[] }>({ sessionId, items: [] })
  const [review, setReview] = useState<{ questions: readonly Question[]; originalTarget: number; source?: ReviewSessionSource } | null>(null)
  const missedQuestions = missed.sessionId === sessionId ? missed.items : []
  const onPersistMissed = persistence?.onPersistMissed
  const onPersistMastered = persistence?.onPersistMastered
  const onQuestionMissed = useCallback((question: Question) => {
    onPersistMissed?.(question)
    setMissed(previous => {
      // A stale callback cannot overwrite questions recorded by a later session.
      if (previous.sessionId > sessionId) return previous
      const items = previous.sessionId === sessionId ? previous.items : []
      const key = questionKey(question)
      return items.some(item => questionKey(item) === key) ? previous : { sessionId, items: [...items, question] }
    })
  }, [sessionId, questionKey, onPersistMissed])
  const onQuestionCorrect = useCallback((question: Question) => {
    onPersistMastered?.(question)
  }, [onPersistMastered])
  const clearReview = useCallback(() => setReview(null), [])
  const beginReview = () => {
    if (!missedQuestions.length) return null
    return missedQuestions
  }
  return { missedQuestions, onQuestionMissed, onQuestionCorrect, review, setReview, clearReview, beginReview }
}
