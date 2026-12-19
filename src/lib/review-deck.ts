import { isKana, isKatakana, toHiragana, toRomaji } from "wanakana"
import type { JapaneseWord, KanjiEntry } from "@/types/japanese"
import type { WordQuestion } from "@/lib/japanese/words"

export type ReviewDeckKind = "words" | "kanji"
export type ReviewItemSource = "saved" | "missed"

export interface ReviewDeckQuestionByKind {
  words: WordQuestion
  kanji: KanjiEntry
}

export interface ReviewDeckItem<Kind extends ReviewDeckKind = ReviewDeckKind> {
  key: string
  source: ReviewItemSource
  addedAt: number
  question: ReviewDeckQuestionByKind[Kind]
}

export interface ReviewDeckStore<Kind extends ReviewDeckKind = ReviewDeckKind> {
  version: 1
  items: ReviewDeckItem<Kind>[]
}

export const MAX_REVIEW_DECK_ITEMS = 100
export const REVIEW_DECK_EVENT = "nihongo-review-deck-updated"

export const reviewDeckKey = (kind: ReviewDeckKind) => `review-deck-${kind}-v1`

export function wordReviewKey(question: WordQuestion): string {
  const word = question.word
  if (!word) return ""
  return `${word.type}:${word.kana}:${word.kanji ?? ""}`
}

export function kanjiReviewKey(entry: KanjiEntry): string {
  return entry.char.trim()
}

export function reviewItemKey<Kind extends ReviewDeckKind>(
  kind: Kind,
  question: ReviewDeckQuestionByKind[Kind],
): string {
  if (kind === "words") return wordReviewKey(question as WordQuestion)
  return kanjiReviewKey(question as KanjiEntry)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0
}

function isOptionalString(value: unknown): value is string | undefined {
  return value === undefined || typeof value === "string"
}

function isOptionalLanguage(value: unknown): value is "en" | "es" | "ja" | undefined {
  return value === undefined || value === "en" || value === "es" || value === "ja"
}

function isValidJapaneseWord(value: unknown): value is JapaneseWord {
  if (!value || typeof value !== "object") return false
  const w = value as Record<string, unknown>
  if (!isNonEmptyString(w.kana) || !isNonEmptyString(w.romaji)) return false
  if (w.type !== "hiragana" && w.type !== "katakana") return false
  if (!Array.isArray(w.groups) || !w.groups.every((g) => typeof g === "string")) return false
  if (!isOptionalString(w.meaning) || !isOptionalLanguage(w.meaningLang) || !isOptionalString(w.kanji)) return false
  if (w.length !== undefined && (typeof w.length !== "number" || !Number.isFinite(w.length))) return false
  return true
}

export function isValidWordQuestion(value: unknown): value is WordQuestion {
  if (!value || typeof value !== "object") return false
  const q = value as Record<string, unknown>
  if (!isValidJapaneseWord(q.word)) return false
  if (q.options !== null && (!Array.isArray(q.options) || !q.options.every((opt) => typeof opt === "string"))) {
    return false
  }
  return true
}

export function isValidKanjiEntry(value: unknown): value is KanjiEntry {
  if (!value || typeof value !== "object") return false
  const k = value as Record<string, unknown>
  if (!isNonEmptyString(k.char)) return false
  if (!isOptionalString(k.meaning_en) || !isOptionalString(k.meaning_es) || !isOptionalString(k.reading) || !isOptionalString(k.jlpt)) {
    return false
  }
  return true
}

function isValidDeckItem<Kind extends ReviewDeckKind>(kind: Kind, value: unknown): value is ReviewDeckItem<Kind> {
  if (!value || typeof value !== "object") return false
  const item = value as Record<string, unknown>
  if (!isNonEmptyString(item.key)) return false
  if (item.source !== "saved" && item.source !== "missed") return false
  if (typeof item.addedAt !== "number" || !Number.isFinite(item.addedAt)) return false
  return kind === "words" ? isValidWordQuestion(item.question) : isValidKanjiEntry(item.question)
}

export function parseReviewDeck<Kind extends ReviewDeckKind>(
  kind: Kind,
  raw: string | null,
): ReviewDeckItem<Kind>[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== "object") return []
    const record = parsed as Record<string, unknown>
    if (record.version !== 1 || !Array.isArray(record.items)) return []
    const seen = new Set<string>()
    const valid: ReviewDeckItem<Kind>[] = []
    for (const candidate of record.items) {
      if (!isValidDeckItem(kind, candidate)) continue
      if (seen.has(candidate.key)) continue
      seen.add(candidate.key)
      if (kind === "words") {
        const wordItem = candidate as ReviewDeckItem<"words">
        const word = wordItem.question.word
        const normalizedItem =
          wordItem.source === "saved" &&
          word?.meaning &&
          !word.meaningLang
            ? {
                ...wordItem,
                question: {
                  ...wordItem.question,
                  word: { ...word, meaningLang: "en" as const },
                },
              }
            : wordItem
        valid.push(normalizedItem as ReviewDeckItem<Kind>)
      } else {
        valid.push(candidate)
      }
      if (valid.length >= MAX_REVIEW_DECK_ITEMS) break
    }
    return valid
  } catch {
    return []
  }
}

function notifyDeckChange(kind: ReviewDeckKind) {
  if (typeof window === "undefined") return
  try {
    window.dispatchEvent(new CustomEvent(REVIEW_DECK_EVENT, { detail: kind }))
  } catch {
    /* ignore event dispatch failures */
  }
}

export function readReviewDeck<Kind extends ReviewDeckKind>(kind: Kind): ReviewDeckItem<Kind>[] {
  if (typeof window === "undefined") return []
  try {
    return parseReviewDeck(kind, window.localStorage.getItem(reviewDeckKey(kind)))
  } catch {
    return []
  }
}

function writeReviewDeck<Kind extends ReviewDeckKind>(kind: Kind, items: ReviewDeckItem<Kind>[]): boolean {
  if (typeof window === "undefined") return false
  const payload: ReviewDeckStore<Kind> = {
    version: 1,
    items: items.slice(0, MAX_REVIEW_DECK_ITEMS),
  }
  try {
    window.localStorage.setItem(reviewDeckKey(kind), JSON.stringify(payload))
    notifyDeckChange(kind)
    return true
  } catch {
    return false
  }
}

export function saveReviewItem<Kind extends ReviewDeckKind>(
  kind: Kind,
  question: ReviewDeckQuestionByKind[Kind],
  source: ReviewItemSource,
  now = Date.now(),
): ReviewDeckItem<Kind>[] {
  const key = reviewItemKey(kind, question)
  if (!key) return readReviewDeck(kind)
  const valid = kind === "words" ? isValidWordQuestion(question) : isValidKanjiEntry(question)
  if (!valid) return readReviewDeck(kind)

  const current = readReviewDeck(kind)
  const keepSaved = current.some((item) => item.key === key && item.source === "saved")
  const nextItem: ReviewDeckItem<Kind> = {
    key,
    source: keepSaved ? "saved" : source,
    addedAt: now,
    question,
  }
  const next = capReviewDeck([nextItem, ...current.filter((item) => item.key !== key)])
  writeReviewDeck(kind, next)
  return next
}

/** Drops the oldest missed items first, so manual saves outlive a run of misses. */
function capReviewDeck<Item extends { source: ReviewItemSource }>(items: Item[]): Item[] {
  let excess = items.length - MAX_REVIEW_DECK_ITEMS
  if (excess <= 0) return items
  const dropped = new Set<Item>()
  for (const source of ["missed", "saved"] as const) {
    for (let i = items.length - 1; i >= 0 && excess > 0; i--) {
      if (items[i]!.source === source) {
        dropped.add(items[i]!)
        excess--
      }
    }
  }
  return items.filter((item) => !dropped.has(item))
}

export function removeReviewItem<Kind extends ReviewDeckKind>(
  kind: Kind,
  keyOrQuestion: string | ReviewDeckQuestionByKind[Kind],
  onlySource?: ReviewItemSource,
): ReviewDeckItem<Kind>[] {
  const key = typeof keyOrQuestion === "string" ? keyOrQuestion : reviewItemKey(kind, keyOrQuestion)
  if (!key) return readReviewDeck(kind)
  const current = readReviewDeck(kind)
  const next = current.filter((item) => item.key !== key || (onlySource !== undefined && item.source !== onlySource))
  if (next.length !== current.length) {
    writeReviewDeck(kind, next)
  }
  return next
}

export function toggleReviewItem<Kind extends ReviewDeckKind>(
  kind: Kind,
  question: ReviewDeckQuestionByKind[Kind],
  source: ReviewItemSource = "saved",
  now = Date.now(),
): { saved: boolean; items: ReviewDeckItem<Kind>[] } {
  const key = reviewItemKey(kind, question)
  if (!key) return { saved: false, items: readReviewDeck(kind) }
  const current = readReviewDeck(kind)
  if (current.some((item) => item.key === key)) {
    return { saved: false, items: removeReviewItem(kind, key) }
  }
  return { saved: true, items: saveReviewItem(kind, question, source, now) }
}

export function hasReviewItem<Kind extends ReviewDeckKind>(
  kind: Kind,
  keyOrQuestion: string | ReviewDeckQuestionByKind[Kind],
): boolean {
  const key = typeof keyOrQuestion === "string" ? keyOrQuestion : reviewItemKey(kind, keyOrQuestion)
  if (!key) return false
  return readReviewDeck(kind).some((item) => item.key === key)
}

export function clearReviewDeck(kind: ReviewDeckKind): void {
  writeReviewDeck(kind, [])
}

const KANJI_RE = /[\u4e00-\u9faf\u3400-\u4dbf]/

/** Build a playable WordQuestion from Text Analyzer word data. */
export function createWordReviewQuestion(input: {
  kana: string
  kanji?: string
  meaning?: string
  romaji?: string
}): WordQuestion | null {
  const kana = input.kana.trim()
  if (!kana || !isKana(kana)) return null
  const customRomaji = input.romaji?.trim().toLowerCase()
  const romaji = customRomaji || toRomaji(kana).trim().toLowerCase()
  if (!romaji) return null
  const type: "hiragana" | "katakana" = isKatakana(kana) ? "katakana" : "hiragana"
  const kanji = input.kanji && KANJI_RE.test(input.kanji) ? input.kanji.trim() : undefined
  const meaning = input.meaning?.trim() || undefined
  return {
    word: {
      kana,
      romaji,
      type,
      groups: [],
      ...(kanji ? { kanji } : {}),
      ...(meaning ? { meaning, meaningLang: "en" as const } : {}),
    },
    options: null,
  }
}

/** Build a playable KanjiEntry from Text Analyzer kanji data. */
export function createKanjiReviewEntry(input: {
  char: string
  meanings?: string[]
  onyomi?: string[]
  kunyomi?: string[]
  jlpt?: string
}): KanjiEntry | null {
  const char = input.char.trim()
  if (!char) return null
  const cleanReading = (list?: string[]) =>
    list?.map((r) => r.replace(/[.-]/g, "").trim()).find((r) => r.length > 0)
  const onyomi = cleanReading(input.onyomi)
  const reading = cleanReading(input.kunyomi) ?? (onyomi ? toHiragana(onyomi) : undefined)
  const meaning_en = input.meanings?.slice(0, 3).join(", ").trim() || undefined
  const jlpt = input.jlpt ? `jlpt-${input.jlpt.toLowerCase()}` : undefined
  return {
    char,
    ...(meaning_en ? { meaning_en } : {}),
    ...(reading ? { reading } : {}),
    ...(jlpt ? { jlpt } : {}),
  }
}

/** Find the first kanji character in a string, if any. */
export function extractFirstKanji(text: string | undefined): string | undefined {
  if (!text) return undefined
  for (const ch of text) {
    if (KANJI_RE.test(ch)) return ch
  }
  return undefined
}
