import { ArrowRight, Bookmark, ChevronDown } from 'lucide-react'
import { memo, useContext, useMemo, useState, type ReactNode } from 'react'
import { LangText } from '@/components/ui/lang-text'
import { useAnnounce } from '@/components/ui/live-region'
import { useI18n as useCoreI18n } from '@/lib/i18n'
import { useIsReviewItemSaved } from '@/hooks/use-review-deck'
import { toggleReviewItem, wordReviewKey } from '@/lib/review-deck'
import { createWordReviewQuestion } from '@/lib/review-deck-analyzer'
import type { WordQuestion } from '@/lib/japanese/words'
import { useReaderI18n as useI18n } from '../i18n'
import type { Segment } from '../lib/analyze'
import { getKanji, type Word } from '../lib/dictionary'
import { furigana, hepburn, isKanji, type FuriganaPart } from '../lib/japanese'
import { ActiveKanji } from './active-kanji'
import { Badge, Card, Ruby, SpeakButton } from './ui'

const POS_CLASS = 'text-[11px] font-medium uppercase tracking-wide text-muted-foreground'

/** "+3" that expands a list; the count says what it opens, so it carries no other text. */
function More({ count, open, onToggle, label }: { count: number; open: boolean; onToggle: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-label={label}
      title={label}
      className="inline-flex min-h-6 min-w-6 items-center justify-center gap-0.5 rounded px-1.5 py-1 text-xs font-medium text-muted-foreground hover:text-foreground"
    >
      <ChevronDown aria-hidden="true" className={`size-3.5 transition ${open ? 'rotate-180' : ''}`} />
      {open ? '' : `+${count}`}
    </button>
  )
}

function Senses({ word, max = 5 }: { word: Word; max?: number }) {
  const { t } = useI18n()
  const [all, setAll] = useState(false)
  const senses = all ? word.senses : word.senses.slice(0, max)
  return (
    <div>
      <ol className="space-y-1.5">
        {senses.map((s, i) => {
          const pos = s.pos.join(', ')
          // A part of speech is shown once, above the first sense it applies to.
          const showPos = pos && pos !== (i ? senses[i - 1]!.pos.join(', ') : '')
          return (
            <li key={i} className="text-sm leading-relaxed">
              {showPos && (
                <div className={`mb-0.5 ${POS_CLASS}`}>
                  <LangText lang="en">{pos}</LangText>
                </div>
              )}
              <span className="mr-1.5 text-muted-foreground tabular-nums">{i + 1}.</span>
              {/* Subject, register or dialect (computing, honorific, Kansai dialect…) before the meaning, as JMdict tags it. */}
              {s.notes.map((n) => (
                <span key={n} className="mr-1 inline-block align-[1px]">
                  <Badge>
                    <LangText lang="en">{n}</LangText>
                  </Badge>
                </span>
              ))}
              <LangText lang="en" className="text-foreground">{s.glosses.join('; ')}</LangText>
            </li>
          )
        })}
      </ol>
      {word.senses.length > max && (
        <div className="mt-1.5">
          <More
            count={word.senses.length - max}
            open={all}
            onToggle={() => setAll(!all)}
            label={all ? t('reader.word.fewerMeanings') : t('reader.word.moreMeanings', { count: '+' + (word.senses.length - max) })}
          />
        </div>
      )}
    </div>
  )
}

export { ActiveKanji }

/** Says where a click on a kanji goes: the side panel on wide screens, a sheet on narrow ones. */
export function KanjiHint({ wide }: { wide: boolean }) {
  const { t } = useI18n()
  return (
    <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <span lang="ja" aria-hidden="true" className="inline-flex size-5 items-center justify-center rounded border border-border bg-card font-hand text-[13px] text-foreground">字</span>
      {wide ? t('reader.kanjiHint.wide') : t('reader.kanjiHint.narrow')}
      {wide && <ArrowRight className="size-3.5" aria-hidden="true" />}
    </span>
  )
}

export function KanjiChips({ text, extra = '', onKanji }: { text: string; extra?: string; onKanji: (c: string) => void }) {
  const { t } = useI18n()
  const active = useContext(ActiveKanji)
  // Kanji from `extra` (another spelling of the word) only appear when KANJIDIC has them.
  const chars = useMemo(
    () => [...new Set([...text].filter(isKanji).concat([...extra].filter((c) => isKanji(c) && getKanji(c))))],
    [text, extra],
  )
  if (!chars.length) return null
  return (
    <div className="flex flex-wrap gap-1.5">
      {chars.map((c) => {
        const k = getKanji(c)
        const open = active === c
        const label = active !== undefined ? t('reader.kanji.showInPanel', { char: c }) : t('reader.kanji.label', { char: c })
        return (
          <button
            key={c}
            type="button"
            onClick={() => onKanji(c)}
            title={label}
            aria-pressed={active !== undefined ? open : undefined}
            className={`group inline-flex items-center gap-1.5 rounded-lg border p-1 text-left transition hover:border-primary hover:bg-primary-soft ${
              open ? 'border-primary bg-primary-soft' : 'border-border bg-background'
            }`}
          >
            <span lang="ja" className="flex size-7 items-center justify-center rounded-md bg-card font-hand text-lg leading-none shadow-sm">
              {c}
            </span>
            {k && (
              <LangText lang="en" className={`max-w-[9rem] truncate text-xs group-hover:text-primary-soft-foreground ${open ? 'text-primary-soft-foreground' : 'text-muted-foreground'}`}>
                {k.meanings.slice(0, 2).join(', ')}
              </LangText>
            )}
            <ArrowRight
              aria-hidden="true"
              className={`mr-0.5 size-3.5 shrink-0 transition group-hover:translate-x-0.5 group-hover:text-primary-soft-foreground ${open ? 'text-primary-soft-foreground' : 'text-muted-foreground'}`}
            />
          </button>
        )
      })}
    </div>
  )
}

function SaveWordButton({ question }: { question: WordQuestion | null }) {
  const { t } = useCoreI18n()
  const announce = useAnnounce()
  const key = question ? wordReviewKey(question) : null
  const saved = useIsReviewItemSaved('words', key)
  if (!question) return null
  const label = t(saved ? 'reviewDeck.removeFromReview' : 'reviewDeck.saveToReview')
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={label}
      title={label}
      onClick={() => {
        const result = toggleReviewItem('words', question, 'saved')
        announce(t(result.saved ? 'reviewDeck.savedToReview' : 'reviewDeck.removedFromReview'))
      }}
      className={
        saved
          ? 'inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary-soft-foreground transition hover:bg-primary-soft'
          : 'inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-primary-soft hover:text-primary-soft-foreground'
      }
    >
      <Bookmark aria-hidden="true" className={saved ? 'size-4 fill-current' : 'size-4'} />
    </button>
  )
}

/** Head of a card: the word with furigana, then its romaji, other spellings and JLPT level on one line. */
function Head({
  parts,
  romaji,
  word,
  shown,
  speakText,
  reviewQuestion,
}: {
  parts: FuriganaPart[]
  romaji: string
  word?: Word
  /** Forms already visible (the word and its reading), left out of the other spellings. */
  shown: string[]
  speakText: string
  reviewQuestion: WordQuestion | null
}) {
  const { t } = useI18n()
  const others = word ? [...word.kanji, ...word.kana].filter((f) => !shown.includes(f)) : []
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <div lang="ja" className="font-hand text-3xl font-medium leading-[1.9]">
          <Ruby parts={parts} />
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-sm font-medium text-primary">{romaji}</span>
          {others.length > 0 && (
            <span lang="ja" className="font-hand text-sm text-muted-foreground" title={t('reader.word.otherSpellings')}>
              {others.join('・')}
            </span>
          )}
          {word?.jlpt && <Badge tone="accent">JLPT {word.jlpt}</Badge>}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <SaveWordButton question={reviewQuestion} />
        <SpeakButton text={speakText} />
      </div>
    </div>
  )
}

/** Dictionary form ← the pieces of the inflected word, each with what it adds: 読む ← 読ん + で (te-form) + … */
function Inflection({ segment, headword, reading }: { segment: Segment; headword: string; reading: string }) {
  const { t } = useI18n()
  const headwordParts = useMemo(() => furigana(headword, reading), [headword, reading])
  const pieces: ReactNode[] = segment.parts.map((p, i) => (
    <span key={i} className="inline-flex items-center gap-1">
      {i > 0 && <span className="text-muted-foreground">+</span>}
      <span lang="ja" className="rounded-md bg-card px-1.5 py-0.5 font-hand shadow-sm">{p.surface}</span>
      {p.note && <LangText lang="en" className="text-xs text-muted-foreground">{p.note}</LangText>}
    </span>
  ))
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-xl bg-background px-3 py-2 text-sm">
      <span lang="ja" className="font-hand text-base font-medium" title={t('reader.word.dictionaryForm')}>
        <Ruby parts={headwordParts} />
      </span>
      {pieces.length > 1 && (
        <>
          <span className="text-muted-foreground" aria-hidden="true">
            ←
          </span>
          {pieces}
        </>
      )}
    </div>
  )
}

/** One word of the analyzed text, with its inflection breakdown and dictionary entry. */
export const SegmentCard = memo(function SegmentCard({
  segment,
  onKanji,
  highlighted,
}: {
  segment: Segment
  onKanji: (c: string) => void
  highlighted?: boolean
}) {
  const { t } = useI18n()
  const [showOthers, setShowOthers] = useState(false)
  const [main, ...others] = segment.entries
  const headword = main ? (main.kanji.find((k) => k === segment.base) ?? main.kanji[0] ?? main.kana[0] ?? segment.base) : segment.base
  const conjugated = segment.parts.length > 0 || segment.base !== segment.surface
  const reviewQuestion = useMemo(() => {
    const kana = main?.kana[0] || segment.reading || segment.surface
    return createWordReviewQuestion({
      kana,
      kanji: main?.kanji[0] ?? segment.surface,
      meaning: main?.senses[0]?.glosses.slice(0, 3).join('; '),
      romaji: !conjugated && segment.reading === kana ? segment.romaji : undefined,
    })
  }, [conjugated, main, segment.reading, segment.romaji, segment.surface])

  return (
    <Card
      className={`flex flex-col gap-3 p-4 transition ${highlighted ? 'ring-2 ring-primary ring-offset-2 ring-offset-background' : ''}`}
    >
      <Head
        parts={segment.furigana}
        romaji={segment.romaji}
        word={main}
        shown={[segment.surface, segment.base, segment.reading, headword, main?.kana[0] ?? '']}
        speakText={segment.surface}
        reviewQuestion={reviewQuestion}
      />

      {conjugated && <Inflection segment={segment} headword={headword} reading={main?.kana[0] ?? ''} />}

      {/* Without a dictionary entry, the tokenizer's part of speech is all there is to say. */}
      {main ? <Senses word={main} /> : <p className={POS_CLASS}><LangText lang="en">{segment.posLabel}</LangText></p>}

      <KanjiChips text={segment.surface} extra={main?.kanji[0]} onKanji={onKanji} />

      {others.length > 0 && (
        <div className="border-t border-border pt-2">
          <More
            count={others.length}
            open={showOthers}
            onToggle={() => setShowOthers(!showOthers)}
            label={showOthers ? t('reader.word.hideMatches') : others.length === 1
              ? t('reader.word.otherMatchOne', { count: '+' + others.length })
              : t('reader.word.otherMatchMany', { count: '+' + others.length })}
          />
          {showOthers && (
            <ul className="mt-2 space-y-2">
              {others.slice(0, 6).map((w) => (
                <li key={w.id} className="text-sm">
                  <span lang="ja" className="font-hand font-medium">{w.kanji[0] ?? w.kana[0]}</span>
                  {w.kanji.length > 0 && <span lang="ja" className="ml-1 font-hand text-muted-foreground">【{w.kana[0]}】</span>}
                  <LangText lang="en" className="ml-2 text-muted-foreground">
                    {w.senses
                      .slice(0, 3)
                      .map((s) => s.glosses.slice(0, 2).join(', '))
                      .join('; ')}
                  </LangText>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  )
})

/** Godan verbs in -u (思う, 言う) end in a う that is not a long vowel; suru nouns like 勉強 do not. */
const endsInVerbU = (w: Word) => w.senses.some((s) => s.pos.some((p) => p.startsWith('godan verb')))

/** A dictionary entry on its own (English search results). */
export const EntryCard = memo(function EntryCard({ word, onKanji }: { word: Word; onKanji: (c: string) => void }) {
  // Every JMdict entry has at least one kana form.
  const reading = word.kana[0]!
  const written = word.kanji[0] ?? reading
  const reviewQuestion = useMemo(
    () =>
      createWordReviewQuestion({
        kana: reading,
        kanji: word.kanji[0],
        meaning: word.senses[0]?.glosses.slice(0, 3).join('; '),
      }),
    [reading, word.kanji, word.senses],
  )
  return (
    <Card className="flex flex-col gap-3 p-4">
      <Head parts={furigana(written, reading)} romaji={hepburn(reading, endsInVerbU(word))} word={word} shown={[written, reading]} speakText={reading} reviewQuestion={reviewQuestion} />
      <Senses word={word} />
      <KanjiChips text={written} onKanji={onKanji} />
    </Card>
  )
})
