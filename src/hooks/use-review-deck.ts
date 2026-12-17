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

export function useReviewDeck<Kind extends ReviewDeckKind>(kind: Kind) {
  const subscribe = useCallback((notify: () => void) => subscribeDeck(kind, notify), [kind])
  const getSnapshot = useCallback(() => getDeckSnapshot(kind), [kind])
  const getServerSnapshot = useCallback(
    () => (kind === "words" ? EMPTY_WORDS : EMPTY_KANJI) as ReviewDeckItem<Kind>[],
    [kind],
  )

  const items = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)

  const questions = useMemo(
    () => items.map((item) => item.question),
    [items],
  )

  const keySet = useMemo(() => new Set(items.map((item) => item.key)), [items])

  const has = useCallback(
    (keyOrQuestion: string | ReviewDeckQuestionByKind[Kind]) => {
      const key = typeof keyOrQuestion === "string" ? keyOrQuestion : reviewItemKey(kind, keyOrQuestion)
      return key ? keySet.has(key) : false
    },
    [kind, keySet],
  )

  const save = useCallback(
    (question: ReviewDeckQuestionByKind[Kind], source: ReviewItemSource = "saved") => {
      saveReviewItem(kind, question, source)
    },
    [kind],
  )

  const remove = useCallback(
    (keyOrQuestion: string | ReviewDeckQuestionByKind[Kind]) => {
      removeReviewItem(kind, keyOrQuestion)
    },
    [kind],
  )

  const toggle = useCallback(
    (question: ReviewDeckQuestionByKind[Kind], source: ReviewItemSource = "saved") => {
      return toggleReviewItem(kind, question, source)
    },
    [kind],
  )

  const clear = useCallback(() => {
    clearReviewDeck(kind)
  }, [kind])

  return {
    items,
    questions,
    count: items.length,
    has,
    save,
    remove,
    toggle,
    clear,
  }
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
