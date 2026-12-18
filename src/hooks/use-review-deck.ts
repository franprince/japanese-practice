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

interface DeckSnapshot<Kind extends ReviewDeckKind = ReviewDeckKind> {
  raw: string | null
  items: readonly ReviewDeckItem<Kind>[]
  keys: ReadonlySet<string>
  questions: readonly ReviewDeckQuestionByKind[Kind][]
}

const EMPTY_KEYS: ReadonlySet<string> = new Set()

const EMPTY_WORDS_SNAPSHOT: DeckSnapshot<"words"> = {
  raw: null,
  items: [],
  keys: EMPTY_KEYS,
  questions: [],
}

const EMPTY_KANJI_SNAPSHOT: DeckSnapshot<"kanji"> = {
  raw: null,
  items: [],
  keys: EMPTY_KEYS,
  questions: [],
}

function emptyDeckSnapshot<Kind extends ReviewDeckKind>(kind: Kind): DeckSnapshot<Kind> {
  return (kind === "words" ? EMPTY_WORDS_SNAPSHOT : EMPTY_KANJI_SNAPSHOT) as DeckSnapshot<Kind>
}

interface DeckStore<Kind extends ReviewDeckKind> {
  kind: Kind
  storageKey: string
  listeners: Set<() => void>
  attached: boolean
  snapshot: DeckSnapshot<Kind>
  onStorage: (event: StorageEvent) => void
  onCustom: (event: Event) => void
}

function syncStoreSnapshot<Kind extends ReviewDeckKind>(store: DeckStore<Kind>): DeckSnapshot<Kind> {
  if (typeof window === "undefined") {
    return emptyDeckSnapshot(store.kind)
  }
  let raw: string | null = null
  try {
    raw = window.localStorage.getItem(store.storageKey)
  } catch {
    store.snapshot = emptyDeckSnapshot(store.kind)
    return store.snapshot
  }
  if (store.snapshot.raw === raw) {
    return store.snapshot
  }
  if (raw === null) {
    store.snapshot = emptyDeckSnapshot(store.kind)
    return store.snapshot
  }
  const items = parseReviewDeck(store.kind, raw)
  const keys = new Set(items.map((item) => item.key))
  const questions = items.map((item) => item.question)
  store.snapshot = { raw, items, keys, questions }
  return store.snapshot
}

function notifyStoreListeners<Kind extends ReviewDeckKind>(store: DeckStore<Kind>) {
  const prev = store.snapshot
  const next = syncStoreSnapshot(store)
  if (next === prev) return
  for (const listener of Array.from(store.listeners)) {
    listener()
  }
}

function createDeckStore<Kind extends ReviewDeckKind>(kind: Kind): DeckStore<Kind> {
  const store: DeckStore<Kind> = {
    kind,
    storageKey: reviewDeckKey(kind),
    listeners: new Set(),
    attached: false,
    snapshot: emptyDeckSnapshot(kind),
    onStorage: (event: StorageEvent) => {
      if (event.key === store.storageKey || event.key === null) {
        notifyStoreListeners(store)
      }
    },
    onCustom: (event: Event) => {
      const detail = (event as CustomEvent<ReviewDeckKind>).detail
      if (!detail || detail === store.kind) {
        notifyStoreListeners(store)
      }
    },
  }
  return store
}

const deckStores: { [Kind in ReviewDeckKind]: DeckStore<Kind> } = {
  words: createDeckStore("words"),
  kanji: createDeckStore("kanji"),
}

function getDeckStore<Kind extends ReviewDeckKind>(kind: Kind): DeckStore<Kind> {
  return deckStores[kind] as DeckStore<Kind>
}

function getDeckSnapshot<Kind extends ReviewDeckKind>(kind: Kind): DeckSnapshot<Kind> {
  if (typeof window === "undefined") {
    return emptyDeckSnapshot(kind)
  }
  const store = getDeckStore(kind)
  if (store.attached) {
    return store.snapshot
  }
  return syncStoreSnapshot(store)
}

function subscribeDeck(kind: ReviewDeckKind, notify: () => void) {
  if (typeof window === "undefined") return () => {}
  const store = getDeckStore(kind)
  store.listeners.add(notify)
  if (!store.attached) {
    syncStoreSnapshot(store)
    window.addEventListener("storage", store.onStorage)
    window.addEventListener(REVIEW_DECK_EVENT, store.onCustom)
    store.attached = true
  }
  return () => {
    store.listeners.delete(notify)
    if (store.listeners.size === 0 && store.attached) {
      window.removeEventListener("storage", store.onStorage)
      window.removeEventListener(REVIEW_DECK_EVENT, store.onCustom)
      store.attached = false
    }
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
const emptySnapshot = () => EMPTY_WORDS_SNAPSHOT
const falseSnapshot = () => false

export function useIsReviewItemSaved(
  kind: ReviewDeckKind | undefined,
  key: string | null | undefined,
): boolean {
  const subscribe = useCallback(
    (notify: () => void) => (kind && key ? subscribeDeck(kind, notify) : noopSubscribe()),
    [kind, key],
  )
  const getSnapshot = useCallback(
    () => (kind && key ? getDeckSnapshot(kind).keys.has(key) : false),
    [kind, key],
  )
  return useSyncExternalStore(subscribe, getSnapshot, falseSnapshot)
}

export function useReviewDeck<Kind extends ReviewDeckKind>(kind: Kind): ReviewDeck<ReviewDeckQuestionByKind[Kind]>
export function useReviewDeck<Question>(kind: ReviewDeckKindFor<Question> | undefined): ReviewDeck<Question>
export function useReviewDeck(kind: ReviewDeckKind | undefined): ReviewDeck<DeckQuestion> {
  const subscribe = useCallback((notify: () => void) => (kind ? subscribeDeck(kind, notify) : noopSubscribe()), [kind])
  const getSnapshot = useCallback(
    (): DeckSnapshot => (kind ? getDeckSnapshot(kind) : EMPTY_WORDS_SNAPSHOT),
    [kind],
  )
  const snapshot: DeckSnapshot = useSyncExternalStore(subscribe, getSnapshot, emptySnapshot)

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

  return useMemo(() => ({
    items: snapshot.items,
    questions: snapshot.questions,
    count: snapshot.items.length,
    keyOf,
    has: (keyOrQuestion) => {
      const key = typeof keyOrQuestion === "string" ? keyOrQuestion : keyOf(keyOrQuestion)
      return key ? snapshot.keys.has(key) : false
    },
    save,
    remove,
    removeMissed,
    toggle,
    clear,
  }), [snapshot, keyOf, save, remove, removeMissed, toggle, clear])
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
