import Link from 'next/link'
import { ArrowRight, Bookmark, RotateCcw, X } from 'lucide-react'
import { memo, useEffect, useMemo, useState } from 'react'
import { Dialog, DialogContent, DialogOverlay, DialogPortal, DialogTitle } from '@/components/ui/dialog'
import { LangText } from '@/components/ui/lang-text'
import { useAnnounce } from '@/components/ui/live-region'
import { useI18n as useCoreI18n } from '@/lib/i18n'
import { useReviewDeck } from '@/hooks/use-review-deck'
import { createKanjiReviewEntry } from '@/lib/review-deck'
import { useReaderI18n as useI18n } from '../i18n'
import { getKanji, getStrokes, wordsWithKanji } from '../lib/dictionary'
import { hepburn, toRomaji } from '../lib/japanese'
import { Badge, IconButton, SpeakButton } from './ui'

function StrokeOrder({ char }: { char: string }) {
  const { t } = useI18n()
  const [paths, setPaths] = useState<string[] | null | undefined>()
  const [run, setRun] = useState(0)
  // Keyed by char by its parent, so each kanji starts from an empty state.
  useEffect(() => {
    getStrokes(char).then((p) => setPaths(p ?? null), () => setPaths(null))
  }, [char])

  return (
    <div className="relative">
      <div className="genko-cell relative size-36 overflow-hidden bg-card">
        {paths ? (
          <svg viewBox="0 0 109 109" className="absolute inset-0 size-full" aria-label={t('reader.kanji.strokeOrderOf', { char })}>
            <g fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3.2">
              <g className="stroke-border">
                {paths.map((d, i) => (
                  <path key={i} d={d} />
                ))}
              </g>
              <g key={run} className="stroke-anim stroke-foreground">
                {paths.map((d, i) => (
                  <path key={i} d={d} pathLength={1} style={{ animationDelay: `${i * 0.55}s` }} />
                ))}
              </g>
            </g>
          </svg>
        ) : (
          <div lang="ja" className="absolute inset-0 flex items-center justify-center font-hand text-8xl">{char}</div>
        )}
      </div>
      {paths && (
        <div className="absolute -right-2 -bottom-2 rounded-xl bg-card shadow-md">
          <IconButton label={t('reader.kanji.replayStrokeOrder')} onClick={() => setRun(run + 1)}>
            <RotateCcw className="size-4" />
          </IconButton>
        </div>
      )}
    </div>
  )
}

/** On'yomi are written in katakana and kun'yomi in hiragana, so the script itself tells them apart. */
function Readings({ label, items }: { label: string; items: string[] }) {
  if (!items.length) return null
  return (
    <div role="group" aria-label={label}>
      <div className="flex flex-wrap gap-1.5">
        {items.map((r) => {
          // KANJIDIC marks okurigana with a dot (つ.ぐ) and affixes with a dash.
          const [stem, okurigana = ''] = r.split('.')
          return (
            <span
              key={r}
              className="inline-flex items-baseline gap-1.5 rounded-lg bg-secondary px-2 py-1"
            >
              <span lang="ja" className="font-hand">
                {stem}
                {okurigana && <span className="text-muted-foreground">{okurigana}</span>}
              </span>
              <span className="text-xs text-muted-foreground">
                {/* Long vowels join only within the stem: おお.きい → ōkii, と.う → tou. */}
                {hepburn(stem!.replace(/-/g, '')) + toRomaji(okurigana)}
              </span>
            </span>
          )
        })}
      </div>
    </div>
  )
}

/** The kanji's details: stroke order, meanings, readings and words that use it. */
export const KanjiDetails = memo(function KanjiDetails({
  char,
  dictVersion = 0,
  onKanji,
  onClose,
}: {
  char: string
  dictVersion?: number
  onKanji: (c: string) => void
  onClose?: () => void
}) {
  const { t } = useI18n()
  const { t: tCore } = useCoreI18n()
  const announce = useAnnounce()
  const kanjiDeck = useReviewDeck('kanji')
  const k = useMemo(() => {
    void dictVersion
    return getKanji(char)
  }, [char, dictVersion])
  const examples = useMemo(() => {
    void dictVersion
    return wordsWithKanji(char)
  }, [char, dictVersion])
  const reviewEntry = useMemo(
    () =>
      k
        ? createKanjiReviewEntry({ char, meanings: k.meanings, onyomi: k.onyomi, kunyomi: k.kunyomi, jlpt: k.jlpt })
        : null,
    [char, k],
  )
  const saved = reviewEntry ? kanjiDeck.has(reviewEntry) : false
  return (
    <div className="space-y-5">
      <div className="flex items-start gap-4">
        <StrokeOrder key={char} char={char} />
        <div className="min-w-0 flex-1 space-y-2 pt-1">
          <div className="flex items-center justify-end gap-1">
            {reviewEntry && (
              <button
                type="button"
                aria-pressed={saved}
                onClick={() => {
                  const result = kanjiDeck.toggle(reviewEntry, 'saved')
                  announce(tCore(result.saved ? 'reviewDeck.savedToReview' : 'reviewDeck.removedFromReview'))
                }}
                className={
                  saved
                    ? 'inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-primary/35 bg-primary-soft px-2 text-[11px] font-medium text-primary-soft-foreground transition hover:bg-primary-soft'
                    : 'inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-border bg-card px-2 text-[11px] font-medium text-muted-foreground transition hover:border-primary/40 hover:bg-primary-soft hover:text-primary-soft-foreground'
                }
              >
                <Bookmark aria-hidden="true" className={saved ? 'size-3 fill-current' : 'size-3'} />
                <span>{tCore('reviewDeck.saveToReview')}</span>
              </button>
            )}
            <SpeakButton text={char} />
            {onClose && (
              <IconButton label={t('reader.close')} onClick={onClose}>
                <X className="size-4" />
              </IconButton>
            )}
          </div>
          {k && (
            <>
              <p className="font-hand text-lg font-medium leading-snug">
                <LangText lang="en">{k.meanings.join(', ')}</LangText>
              </p>
              <div className="flex flex-wrap gap-1.5">
                <Badge>
                  {k.strokeCount === 1
                    ? t('reader.kanji.strokeOne', { count: k.strokeCount })
                    : t('reader.kanji.strokes', { count: k.strokeCount })}
                </Badge>
                {k.jlpt && <Badge tone="accent">JLPT {k.jlpt}</Badge>}
              </div>
            </>
          )}
        </div>
      </div>
      {k && (
        <div className="space-y-2">
          <Readings label={t('reader.kanji.onyomi')} items={k.onyomi} />
          <Readings label={t('reader.kanji.kunyomi')} items={k.kunyomi} />
        </div>
      )}
      {examples.length > 0 && (
        <div className="border-t border-dashed border-border pt-2">
          <ul className="divide-y divide-border" aria-label={t('reader.kanji.wordsWith', { char })}>
            {examples.map((w) => (
              <li key={w.id} className="flex items-baseline gap-3 py-2">
                <span lang="ja" className="inline-flex shrink-0 items-baseline font-hand text-lg">
                  {[...w.kanji[0]!].map((c, i) =>
                    c !== char && getKanji(c) ? (
                      <button
                        key={i}
                        type="button"
                        onClick={() => onKanji(c)}
                        className="inline-flex min-h-6 min-w-6 items-center justify-center rounded px-0.5 hover:text-primary"
                      >
                        {c}
                      </button>
                    ) : (
                      <span key={i} className={c === char ? 'text-primary' : ''}>
                        {c}
                      </span>
                    ),
                  )}
                </span>
                <span lang="ja" className="shrink-0 font-hand text-sm text-primary">{w.kana[0]}</span>
                <LangText lang="en" className="min-w-0 truncate text-sm text-muted-foreground">{w.senses[0]?.glosses.slice(0, 3).join(', ')}</LangText>
              </li>
            ))}
          </ul>
        </div>
      )}
      {kanjiDeck.count > 0 && (
        <div className="pt-1">
          <Link
            href="/kanji?review=1"
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-4 py-2.5 text-xs font-semibold text-foreground transition hover:border-primary/40 hover:bg-primary-soft hover:text-primary-soft-foreground"
          >
            <span>{tCore('reviewDeck.practiceSavedKanji')}</span>
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}
    </div>
  )
})

/** Bottom sheet for narrow screens; wide screens show KanjiDetails in the page's side panel. */
export const KanjiSheet = memo(function KanjiSheet({
  open,
  char,
  dictVersion = 0,
  onClose,
  onKanji,
}: {
  open?: boolean
  char?: string
  dictVersion?: number
  onClose: () => void
  onKanji: (c: string) => void
}) {
  const { t } = useI18n()
  const isOpen = open ?? Boolean(char)

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose()
      }}
    >
      <DialogPortal>
        <DialogOverlay className="backdrop-blur-[2px]" />
        <DialogContent
          aria-describedby={undefined}
          className="inset-x-0 bottom-0 flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-[20px] shadow-2xl"
        >
          <DialogTitle className="sr-only">{char ? t('reader.kanji.label', { char }) : t('reader.kanji')}</DialogTitle>
          {char && (
            <div className="overflow-y-auto px-5 py-5">
              <KanjiDetails char={char} dictVersion={dictVersion} onKanji={onKanji} onClose={onClose} />
            </div>
          )}
        </DialogContent>
      </DialogPortal>
    </Dialog>
  )
})
