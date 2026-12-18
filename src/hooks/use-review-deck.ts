"use client"

import { useCallback, useMemo, useSyncExternalStore } from "react"
import {
  clearReviewDeck,
  parseReviewDeck,
  removeReviewItem,
  REVIEW_DECK_EVENT,
  reviewDeckKey,
  reviewItemKey,
  saveReviewItem,
  toggleReviewItem,
  type ReviewDeckItem,
  type ReviewDeckKind,
  type ReviewDeckQuestionByKind,
  type ReviewItemSource,
} from "@/lib/review-deck"

const EMPTY_WORDS: ReviewDeckItem<"words">[] = []
const EMPTY_KANJI: ReviewDeckItem<"kanji">[] = []

const snapshotCache: {
  words: { raw: string | null; items: ReviewDeckItem<"words">[] }
  kanji: { raw: string | null; items: ReviewDeckItem<"kanji">[] }
} = {
  words: { raw: null, items: EMPTY_WORDS },
  kanji: { raw: null, items: EMPTY_KANJI },
}

function getDeckSnapshot<Kind extends ReviewDeckKind>(kind: Kind): ReviewDeckItem<Kind>[] {
  if (typeof window === "undefined") {
    return (kind === "words" ? EMPTY_WORDS : EMPTY_KANJI) as ReviewDeckItem<Kind>[]
  }
  let raw: string | null = null
  try {
    raw = window.localStorage.getItem(reviewDeckKey(kind))
  } catch {
    return (kind === "words" ? EMPTY_WORDS : EMPTY_KANJI) as ReviewDeckItem<Kind>[]
  }
  const cache = snapshotCache[kind]
  if (cache.raw === raw) {
    return cache.items as ReviewDeckItem<Kind>[]
  }
  const parsed = parseReviewDeck(kind, raw)
  if (kind === "words") {
    snapshotCache.words = { raw, items: parsed as ReviewDeckItem<"words">[] }
  } else {
    snapshotCache.kanji = { raw, items: parsed as ReviewDeckItem<"kanji">[] }
  }
  return parsed
}

function subscribeDeck(kind: ReviewDeckKind, notify: () => void) {
  if (typeof window === "undefined") return () => {}
  const storageKey = reviewDeckKey(kind)
  const onStorage = (event: StorageEvent) => {
    if (event.key === storageKey || event.key === null) notify()
  }
  const onCustom = (event: Event) => {
    const detail = (event as CustomEvent<ReviewDeckKind>).detail
    if (!detail || detail === kind) notify()
  }
  window.addEventListener("storage", onStorage)
  window.addEventListener(REVIEW_DECK_EVENT, onCustom)
  return () => {
    window.removeEventListener("storage", onStorage)
    window.removeEventListener(REVIEW_DECK_EVENT, onCustom)
  }
}

export interface ReviewDeckEntry<Question> {
  key: string
  source: ReviewItemSource
  addedAt: number
  question: Question
}

export interface ReviewDeck<Question> {
  items: readonly ReviewDeckEntry<Question>[]
  questions: readonly Question[]
  count: number
  keyOf: (question: Question) => string
  has: (keyOrQuestion: string | Question) => boolean
  save: (question: Question, source?: ReviewItemSource) => void
  remove: (keyOrQuestion: string | Question) => void
  removeMissed: (keyOrQuestion: string | Question) => void
  toggle: (question: Question, source?: ReviewItemSource) => { saved: boolean }
  clear: () => void
}

/** The deck kind whose stored questions have exactly this type, if any. */
export type ReviewDeckKindFor<Question> = {
  [Kind in ReviewDeckKind]: [Question] extends [ReviewDeckQuestionByKind[Kind]]
    ? [ReviewDeckQuestionByKind[Kind]] extends [Question] ? Kind : never
    : never
}[ReviewDeckKind]

type DeckQuestion = ReviewDeckQuestionByKind[ReviewDeckKind]

const noopSubscribe = () => () => {}
const emptySnapshot = () => EMPTY_WORDS

export function useReviewDeck<Kind extends ReviewDeckKind>(kind: Kind): ReviewDeck<ReviewDeckQuestionByKind[Kind]>
export function useReviewDeck<Question>(kind: ReviewDeckKindFor<Question> | undefined): ReviewDeck<Question>
export function useReviewDeck(kind: ReviewDeckKind | undefined): ReviewDeck<DeckQuestion> {
  const subscribe = useCallback((notify: () => void) => (kind ? subscribeDeck(kind, notify) : noopSubscribe()), [kind])
  const getSnapshot = useCallback(() => (kind ? getDeckSnapshot(kind) : EMPTY_WORDS), [kind])
  const items: readonly ReviewDeckItem[] = useSyncExternalStore(subscribe, getSnapshot, emptySnapshot)

  const keyOf = useCallback((question: DeckQuestion) => (kind ? reviewItemKey(kind, question) : ""), [kind])
  const save = useCallback(
    (question: DeckQuestion, source: ReviewItemSource = "saved") => {
      if (kind) saveReviewItem(kind, question, source)
    },
    [kind],
  )
  const remove = useCallback(
    (keyOrQuestion: string | DeckQuestion) => {
      if (kind) removeReviewItem(kind, keyOrQuestion)
    },
    [kind],
  )
  const removeMissed = useCallback(
    (keyOrQuestion: string | DeckQuestion) => {
      if (kind) removeReviewItem(kind, keyOrQuestion, "missed")
    },
    [kind],
  )
  const toggle = useCallback(
    (question: DeckQuestion, source: ReviewItemSource = "saved") =>
      kind ? toggleReviewItem(kind, question, source) : { saved: false },
    [kind],
  )
  const clear = useCallback(() => {
    if (kind) clearReviewDeck(kind)
  }, [kind])

  return useMemo(() => {
    const keys = new Set(items.map((item) => item.key))
    return {
      items,
      questions: items.map((item) => item.question),
      count: items.length,
      keyOf,
      has: (keyOrQuestion) => {
        const key = typeof keyOrQuestion === "string" ? keyOrQuestion : keyOf(keyOrQuestion)
        return key ? keys.has(key) : false
      },
      save,
      remove,
      removeMissed,
      toggle,
      clear,
    }
  }, [items, keyOf, save, remove, removeMissed, toggle, clear])
}

export function useReviewDeckCounts() {
  const words = useReviewDeck("words")
  const kanji = useReviewDeck("kanji")
  return {
    wordsCount: words.count,
    kanjiCount: kanji.count,
    totalCount: words.count + kanji.count,
  }
}
