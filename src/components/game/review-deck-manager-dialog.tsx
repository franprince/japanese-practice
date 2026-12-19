"use client"

import { useEffect, useId, useRef, useState } from "react"
import { Trash2, X } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { LangText } from "@/components/ui/lang-text"
import { useAnnounce } from "@/components/ui/live-region"
import { useReviewDeck, type ReviewDeckEntry } from "@/hooks/use-review-deck"
import { useI18n, type Language } from "@/lib/i18n"
import type { ReviewDeckKind, ReviewItemSource } from "@/lib/review-deck"
import type { WordQuestion } from "@/lib/japanese/words"
import { normalizeLang } from "@/lib/japanese/wordsets"
import type { KanjiEntry } from "@/types/japanese"
import { cn } from "@/lib/core"

type SourceFilter = "all" | ReviewItemSource

export interface ReviewDeckManagerDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Lock to a single deck on practice pages. Omit on Home to switch between Words and Kanji. */
  kind?: ReviewDeckKind
  /** Launch review for the active deck. */
  onStartReview?: (kind: ReviewDeckKind) => void
}

function resolveKanjiMeaning(entry: KanjiEntry, lang: Language): { text?: string; lang?: Language } {
  if (lang === "es") {
    if (entry.meaning_es) return { text: entry.meaning_es }
    if (entry.meaning_en) return { text: entry.meaning_en, lang: "en" }
    return {}
  }
  if (entry.meaning_en) {
    return { text: entry.meaning_en, lang: lang === "en" ? undefined : "en" }
  }
  if (entry.meaning_es) {
    return { text: entry.meaning_es, lang: "es" }
  }
  return {}
}

export function ReviewDeckManagerDialog({
  open,
  onOpenChange,
  kind,
  onStartReview,
}: ReviewDeckManagerDialogProps) {
  const { t, lang } = useI18n()
  const announce = useAnnounce()
  const clearConfirmId = useId()
  const wordsDeck = useReviewDeck("words")
  const kanjiDeck = useReviewDeck("kanji")

  const [selectedKind, setSelectedKind] = useState<ReviewDeckKind | null>(null)
  const [filter, setFilter] = useState<SourceFilter>("all")
  const [confirmingClear, setConfirmingClear] = useState(false)

  const closeButtonRef = useRef<HTMLButtonElement | null>(null)
  const allFilterButtonRef = useRef<HTMLButtonElement | null>(null)
  const clearDeckButtonRef = useRef<HTMLButtonElement | null>(null)
  const cancelClearButtonRef = useRef<HTMLButtonElement | null>(null)
  const removeButtonRefs = useRef(new Map<string, HTMLButtonElement>())
  const focusFrameRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (focusFrameRef.current !== null) {
        cancelAnimationFrame(focusFrameRef.current)
      }
    }
  }, [])

  const scheduleFocus = (getTarget: () => HTMLElement | null | undefined) => {
    if (focusFrameRef.current !== null) {
      cancelAnimationFrame(focusFrameRef.current)
    }
    focusFrameRef.current = requestAnimationFrame(() => {
      focusFrameRef.current = null
      const target = getTarget()
      if (
        target &&
        target.isConnected &&
        !("disabled" in target && Boolean((target as HTMLButtonElement).disabled))
      ) {
        target.focus()
      }
    })
  }

  const defaultKind: ReviewDeckKind = kind ?? (wordsDeck.count > 0 ? "words" : kanjiDeck.count > 0 ? "kanji" : "words")
  const activeKind: ReviewDeckKind = kind ?? selectedKind ?? defaultKind

  const activeItems = activeKind === "words" ? wordsDeck.items : kanjiDeck.items
  const totalCount = activeItems.length
  const savedCount = activeItems.filter((item) => item.source === "saved").length
  const missedCount = activeItems.filter((item) => item.source === "missed").length

  const filteredItems = filter === "all"
    ? activeItems
    : activeItems.filter((item) => item.source === filter)

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      if (focusFrameRef.current !== null) {
        cancelAnimationFrame(focusFrameRef.current)
        focusFrameRef.current = null
      }
      setConfirmingClear(false)
      setFilter("all")
      setSelectedKind(null)
    }
    onOpenChange(nextOpen)
  }

  const handleSelectKind = (nextKind: ReviewDeckKind) => {
    setSelectedKind(nextKind)
    setFilter("all")
    setConfirmingClear(false)
  }

  const handleSelectFilter = (nextFilter: SourceFilter) => {
    setFilter(nextFilter)
    setConfirmingClear(false)
  }

  const handleRemove = (key: string) => {
    const removedIndex = filteredItems.findIndex((item) => item.key === key)
    const remainingFiltered = filteredItems.filter((item) => item.key !== key)
    const nextTotalCount = activeItems.filter((item) => item.key !== key).length
    const nextKey =
      remainingFiltered.length > 0
        ? remainingFiltered[Math.min(Math.max(0, removedIndex), remainingFiltered.length - 1)]?.key
        : undefined

    if (activeKind === "words") wordsDeck.remove(key)
    else kanjiDeck.remove(key)
    setConfirmingClear(false)
    announce(t("reviewDeck.removedFromReview"))

    scheduleFocus(() => {
      if (nextKey) {
        const nextRowButton = removeButtonRefs.current.get(nextKey)
        if (nextRowButton) return nextRowButton
      }
      return nextTotalCount > 0 ? allFilterButtonRef.current : closeButtonRef.current
    })
  }

  const clearConfirmPrompt = t(
    totalCount === 1 ? "reviewDeck.clearDeckConfirmOne" : "reviewDeck.clearDeckConfirm",
    { count: totalCount },
  )

  const handleRequestClear = () => {
    if (totalCount === 0) return
    setConfirmingClear(true)
    announce(clearConfirmPrompt)
    scheduleFocus(() => cancelClearButtonRef.current)
  }

  const handleCancelClear = () => {
    setConfirmingClear(false)
    scheduleFocus(() => clearDeckButtonRef.current)
  }

  const handleConfirmClear = () => {
    if (activeKind === "words") wordsDeck.clear()
    else kanjiDeck.clear()
    setConfirmingClear(false)
    setFilter("all")
    announce(t("reviewDeck.deckCleared"))
    scheduleFocus(() => closeButtonRef.current)
  }

  const title = activeKind === "words"
    ? t("reviewDeck.dialogTitleWords")
    : t("reviewDeck.dialogTitleKanji")

  const totalLabel = t(totalCount === 1 ? "reviewDeck.dialogCountOne" : "reviewDeck.dialogCount", { count: totalCount })
  const savedLabel = t(savedCount === 1 ? "reviewDeck.savedCountOne" : "reviewDeck.savedCount", { count: savedCount })
  const missedLabel = t(missedCount === 1 ? "reviewDeck.missedCountOne" : "reviewDeck.missedCount", { count: missedCount })
  const subtitle = totalCount > 0 ? `${totalLabel} (${savedLabel} · ${missedLabel})` : t("reviewDeck.emptyDeck")

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogPortal>
        <DialogOverlay className="fixed inset-0 z-[100] bg-black/40 backdrop-blur-[2px]" />
        <DialogContent
          data-testid="review-deck-manager-dialog"
          onKeyDown={(event) => event.stopPropagation()}
          className="fixed inset-x-0 bottom-0 z-[101] flex max-h-[88dvh] flex-col overflow-hidden rounded-t-2xl border border-border bg-card text-card-foreground shadow-2xl sm:inset-auto sm:left-1/2 sm:top-1/2 sm:w-[min(540px,calc(100vw_-_2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl"
        >
          <header className="flex shrink-0 items-start justify-between gap-3 border-b border-border/70 px-6 pb-4 pt-5">
            <div className="min-w-0">
              <DialogTitle className="text-lg font-bold tracking-tight text-foreground">
                {title}
              </DialogTitle>
              <DialogDescription className="mt-0.5 text-xs text-muted-foreground">
                {subtitle}
              </DialogDescription>
            </div>
            <Button
              ref={closeButtonRef}
              type="button"
              variant="ghost"
              size="icon"
              className="size-9 shrink-0 rounded-xl"
              aria-label={t("practice.close")}
              onClick={() => handleOpenChange(false)}
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          </header>

          {!kind && (
            <div
              role="tablist"
              aria-label={t("reviewDeck.dialogTitle")}
              className="flex shrink-0 items-center gap-2 border-b border-border/60 bg-muted/25 px-6 py-2.5"
            >
              {(["words", "kanji"] as const).map((tabKind) => {
                const count = tabKind === "words" ? wordsDeck.count : kanjiDeck.count
                const selected = activeKind === tabKind
                return (
                  <button
                    key={tabKind}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => handleSelectKind(tabKind)}
                    className={cn(
                      "rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                      selected
                        ? "bg-card text-foreground shadow-xs ring-1 ring-border"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {t(tabKind === "words" ? "reviewDeck.tabWords" : "reviewDeck.tabKanji", { count })}
                  </button>
                )
              })}
            </div>
          )}

          <div className="flex shrink-0 flex-wrap items-center gap-2 px-6 pb-3 pt-4" role="group" aria-label={t("reviewDeck.dialogTitle")}>
            {(
              [
                { id: "all", label: t("reviewDeck.filterAll", { count: totalCount }) },
                { id: "saved", label: t("reviewDeck.filterSaved", { count: savedCount }) },
                { id: "missed", label: t("reviewDeck.filterMissed", { count: missedCount }) },
              ] as const
            ).map((tab) => {
              const active = filter === tab.id
              return (
                <button
                  key={tab.id}
                  ref={tab.id === "all" ? allFilterButtonRef : undefined}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSelectFilter(tab.id)}
                  className={cn(
                    "rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors",
                    active
                      ? "border-foreground bg-foreground text-background"
                      : "border-border bg-card text-muted-foreground hover:bg-secondary hover:text-foreground",
                  )}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6">
            {filteredItems.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                {t(totalCount === 0 ? "reviewDeck.emptyDeck" : "reviewDeck.emptyFilter")}
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {activeKind === "words"
                  ? (filteredItems as readonly ReviewDeckEntry<WordQuestion>[]).map((item) => {
                      const { word } = item.question
                      if (!word) return null
                      const resolvedMeaningLang = word.meaningLang ?? normalizeLang(lang)
                      const meaningLang = resolvedMeaningLang !== lang ? resolvedMeaningLang : undefined
                      return (
                        <li key={item.key} className="flex items-center justify-between gap-4 py-3.5">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                              <span lang="ja" className="text-base font-bold text-foreground">
                                {word.kana}
                              </span>
                              {word.kanji && (
                                <span lang="ja" className="text-sm font-medium text-foreground/85">
                                  {word.kanji}
                                </span>
                              )}
                              <span className="text-sm font-medium text-muted-foreground">
                                ({word.romaji})
                              </span>
                            </div>
                            {word.meaning && (
                              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                                <LangText lang={meaningLang}>{word.meaning}</LangText>
                              </p>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-2.5">
                            <SourceBadge source={item.source} />
                            <Button
                              ref={(node) => {
                                if (node) removeButtonRefs.current.set(item.key, node)
                                else removeButtonRefs.current.delete(item.key)
                              }}
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={t("reviewDeck.removeItemAria", { item: word.kana })}
                              onClick={() => handleRemove(item.key)}
                              className="size-8 rounded-lg text-muted-foreground hover:bg-destructive-soft hover:text-destructive"
                            >
                              <Trash2 className="size-4" aria-hidden="true" />
                            </Button>
                          </div>
                        </li>
                      )
                    })
                  : (filteredItems as readonly ReviewDeckEntry<KanjiEntry>[]).map((item) => {
                      const entry = item.question
                      const meaning = resolveKanjiMeaning(entry, lang)
                      return (
                        <li key={item.key} className="flex items-center justify-between gap-4 py-3.5">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                              <span lang="ja" className="text-lg font-bold text-foreground">
                                {entry.char}
                              </span>
                              {entry.reading && (
                                <span lang="ja" className="text-sm font-medium text-muted-foreground">
                                  ({entry.reading})
                                </span>
                              )}
                            </div>
                            {meaning.text && (
                              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                                <LangText lang={meaning.lang}>{meaning.text}</LangText>
                              </p>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-2.5">
                            <SourceBadge source={item.source} />
                            <Button
                              ref={(node) => {
                                if (node) removeButtonRefs.current.set(item.key, node)
                                else removeButtonRefs.current.delete(item.key)
                              }}
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={t("reviewDeck.removeItemAria", { item: entry.char })}
                              onClick={() => handleRemove(item.key)}
                              className="size-8 rounded-lg text-muted-foreground hover:bg-destructive-soft hover:text-destructive"
                            >
                              <Trash2 className="size-4" aria-hidden="true" />
                            </Button>
                          </div>
                        </li>
                      )
                    })}
              </ul>
            )}
          </div>

          <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-t border-border bg-muted/30 px-6 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <div className="flex flex-wrap items-center gap-2">
              {confirmingClear ? (
                <>
                  <span id={clearConfirmId} className="text-xs font-medium text-destructive">
                    {clearConfirmPrompt}
                  </span>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    aria-describedby={clearConfirmId}
                    className="min-h-9 text-xs font-semibold"
                    onClick={handleConfirmClear}
                  >
                    {t("reviewDeck.clearDeckConfirmAction")}
                  </Button>
                  <Button
                    ref={cancelClearButtonRef}
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="min-h-9 text-xs"
                    onClick={handleCancelClear}
                  >
                    {t("common.cancel")}
                  </Button>
                </>
              ) : (
                <Button
                  ref={clearDeckButtonRef}
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={totalCount === 0}
                  className="min-h-9 text-xs font-semibold"
                  onClick={handleRequestClear}
                >
                  {t("reviewDeck.clearDeck")}
                </Button>
              )}
            </div>

            {onStartReview && totalCount > 0 && !confirmingClear && (
              <Button
                type="button"
                size="sm"
                className="ink-button min-h-9 px-4 text-xs font-semibold"
                onClick={() => {
                  handleOpenChange(false)
                  onStartReview(activeKind)
                }}
              >
                {t("reviewDeck.reviewNow", { count: totalCount })}
              </Button>
            )}
          </footer>
        </DialogContent>
      </DialogPortal>
    </Dialog>
  )
}

function SourceBadge({ source }: { source: ReviewItemSource }) {
  const { t } = useI18n()
  return (
    <span
      className={cn(
        "rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
        source === "missed"
          ? "border-primary/35 bg-primary-soft text-primary-soft-foreground"
          : "border-border bg-secondary text-muted-foreground",
      )}
    >
      {t(source === "missed" ? "reviewDeck.sourceMissed" : "reviewDeck.sourceSaved")}
    </span>
  )
}
