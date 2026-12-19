import { useAnnounce } from '@/components/ui/live-region'
import { ChevronDown, PanelRightOpen, X } from 'lucide-react'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { useReaderI18n as useI18n } from '../i18n'
import { transcriptions, type ReadingLine } from '../lib/analyze'
import { toTag } from '../lib/languages'
import { LanguagePicker } from './LanguagePicker'
import {
  DictionaryFootnote,
  DisplayControls,
  ProviderBadge,
  Reading,
  TranscriptionRows,
  TranslationContent,
  TranslationLinks,
  type DisplayOptions,
  type LanguageControls,
  type Translation,
} from './SentenceView'
import { SegmentCard } from './WordCard'
import { Card, CopyButton, IconButton, Skeleton, SpeakButton } from './ui'

type LyricsRowData = {
  start: number
  source: ReadingLine[]
  rowReadings: ReturnType<typeof transcriptions>[]
  skeletonWidths: string[]
  rowTranslation?: Translation
  speakText: string
  speakLabel: string
  wordIndices: Set<number>
}

export const LyricsRow = memo(function LyricsRow({
  row,
  readingOptions,
  showRomaji,
  pending,
  showTranslationColumn,
  translationLang,
  selectedWordIndex,
  onSelect,
  onKanji,
}: {
  row: LyricsRowData
  readingOptions: DisplayOptions
  showRomaji: boolean
  pending: boolean
  showTranslationColumn: boolean
  translationLang?: string
  selectedWordIndex?: number
  onSelect: (index: number) => void
  onKanji: (char: string) => void
}) {
  const { t } = useI18n()
  return (
    <div
      role="listitem"
      className="border-b border-border px-4 py-4 last:border-b-0 sm:px-5"
    >
      <div className="flex items-start gap-2">
        <div className={`grid min-w-0 flex-1 gap-3 ${showTranslationColumn ? 'md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] md:gap-8' : ''}`}>
          <div className="min-w-0 space-y-3">
            {row.source.map((line, offset) => {
              const i = row.start + offset
              if (!line.text.trim()) return <div key={i} aria-hidden="true" className="h-6" />
              const word = selectedWordIndex !== undefined
                ? line.segments.find((s) => s.type === 'word' && s.index === selectedWordIndex)
                : undefined
              return (
                <div key={i}>
                  <Reading
                    segments={line.segments}
                    options={readingOptions}
                    selected={word ? selectedWordIndex : undefined}
                    onSelect={onSelect}
                    className="text-xl sm:text-2xl"
                  />
                  {showRomaji && (
                    <p className="break-words text-sm leading-relaxed text-muted-foreground">
                      {row.rowReadings[offset]!.romaji}
                    </p>
                  )}
                  {word && (
                    <div id={`word-${word.index}`} className="mt-3 max-w-xl scroll-mt-4">
                      <div className="mb-1 flex justify-end">
                        <IconButton label={t('reader.lyrics.closeWordDetails')} onClick={() => onSelect(word.index)}>
                          <X className="size-4" />
                        </IconButton>
                      </div>
                      <SegmentCard key={word.index} segment={word} onKanji={onKanji} />
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          {pending && (
            <div className="min-w-0 self-start pt-2">
              <Skeleton widths={row.skeletonWidths} className="py-1" />
            </div>
          )}
          {row.rowTranslation && (
            <div className="min-w-0 self-start pt-1 sm:pt-1.5" lang={translationLang} dir="auto">
              <TranslationContent translation={row.rowTranslation} attribution={false} />
            </div>
          )}
        </div>
        {/* At the row's edge, so it doesn't sit between the lyrics and their translation. */}
        <SpeakButton
          text={row.speakText}
          label={row.speakLabel}
        />
      </div>
    </div>
  )
})

export const LyricsView = memo(function LyricsView({ text, lines, translation, options, onOptions, language, selected, onSelect, onKanji, onShowKanji, onRetryTranslation }: {
  text: string
  lines: ReadingLine[]
  translation?: Translation
  options: DisplayOptions
  onOptions: (o: DisplayOptions) => void
  language: LanguageControls
  selected?: number
  onSelect: (index: number) => void
  onKanji: (char: string) => void
  /** Set while the kanji panel is folded away; the toolbar then offers a way to bring it back. */
  onShowKanji?: () => void
  onRetryTranslation?: () => void
}) {
  const { t } = useI18n()
  const announce = useAnnounce()
  const toolbarRef = useRef<HTMLDivElement>(null)
  const [transcriptionsOpen, setTranscriptionsOpen] = useState(false)
  const readings = useMemo(() => lines.map((line) => transcriptions(line.segments)), [lines])
  const fullTranscriptions = useMemo(
    () => ({
      hiragana: readings.map((line) => line.hiragana).join('\n'),
      romaji: readings.map((line) => line.romaji).join('\n'),
    }),
    [readings],
  )

  useEffect(() => {
    const el = toolbarRef.current
    if (!el) return
    const root = document.documentElement
    const update = () => {
      const height = Math.ceil(el.getBoundingClientRect().height)
      root.style.setProperty('--sticky-header-offset', `${height + 12}px`)
    }
    update()
    if (typeof ResizeObserver === 'undefined') {
      return () => {
        root.style.removeProperty('--sticky-header-offset')
      }
    }
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => {
      observer.disconnect()
      root.style.removeProperty('--sticky-header-offset')
    }
  }, [])
  const readingOptions = useMemo(() => ({ ...options, romaji: false }), [options])
  const groups = useMemo(
    () => translation?.status === 'done'
      ? translation.groups ?? (translation.lines
        ? translation.lines.map((text, i) => ({ start: i, end: i, text }))
        : [{ start: 0, end: lines.length - 1, text: translation.value }])
      : lines.map((_, i) => ({ start: i, end: i, text: '' })),
    [translation, lines],
  )

  const rows = useMemo<LyricsRowData[]>(() => {
    const result: LyricsRowData[] = []
    for (const group of groups) {
      const source = lines.slice(group.start, group.end + 1)
      if (source.every((line) => !line.text.trim())) continue
      const wordIndices = new Set<number>()
      for (const line of source) {
        if (!line.text.trim()) continue
        for (const segment of line.segments) {
          if (segment.type === 'word') wordIndices.add(segment.index)
        }
      }
      result.push({
        start: group.start,
        source,
        rowReadings: readings.slice(group.start, group.end + 1),
        skeletonWidths: source.map((_, i) => ['90%', '65%', '78%'][i % 3]!),
        rowTranslation: translation?.status === 'done' ? { ...translation, value: group.text } : undefined,
        speakText: source.map((line) => line.text).join('\n'),
        speakLabel: group.start === group.end
          ? t('reader.lyrics.listenLine', { line: group.start + 1 })
          : t('reader.lyrics.listenLines', { start: group.start + 1, end: group.end + 1 }),
        wordIndices,
      })
    }
    return result
  }, [groups, lines, readings, translation, t])

  const pending = !translation || translation.status === 'loading'
  const showTranslationColumn = translation?.status === 'done' || pending
  const translationLang = language.target ? toTag(language.target) : undefined
  const wasPending = useRef(false)
  useEffect(() => {
    if (pending && !wasPending.current) {
      announce(t('reader.translation.translating'))
    }
    wasPending.current = pending
  }, [announce, pending, t])

  return (
    <Card>
      <div ref={toolbarRef} className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-t-2xl border-b border-border bg-card/95 px-3 py-3 backdrop-blur-md sm:px-4">
        <div className="flex items-center gap-1">
          <LanguagePicker {...language} />
          {translation?.status === 'done' && <CopyButton text={translation.value} label={t('reader.translation.copy')} />}
        </div>
        <div className="flex items-center gap-1">
          <DisplayControls text={text} options={options} onOptions={onOptions} />
          {onShowKanji && (
            <IconButton label={t('reader.showKanjiPanel')} onClick={onShowKanji}>
              <PanelRightOpen className="size-4" />
            </IconButton>
          )}
        </div>
      </div>
      {(translation?.status === 'error' || translation?.status === 'unavailable') && (
        <div className="border-b border-border px-5 py-4">
          <TranslationContent
            translation={translation}
            text={text}
            target={language.target}
            onRetry={onRetryTranslation}
          />
        </div>
      )}
      <div role="list" aria-label={t('reader.lyrics.listLabel')}>
        {rows.map((row) => (
          <LyricsRow
            key={row.start}
            row={row}
            readingOptions={readingOptions}
            showRomaji={options.romaji}
            pending={pending}
            showTranslationColumn={showTranslationColumn}
            translationLang={translationLang}
            selectedWordIndex={selected !== undefined && row.wordIndices.has(selected) ? selected : undefined}
            onSelect={onSelect}
            onKanji={onKanji}
          />
        ))}
      </div>
      {translation?.status !== 'unavailable' && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2 sm:px-4">
          <TranslationLinks text={text} target={language.target} />
          <div className="flex items-center gap-2">
            {translation?.status === 'done' && <ProviderBadge provider={translation.provider} />}
          </div>
        </div>
      )}
      <details
        className="group border-t border-border"
        onToggle={(e) => setTranscriptionsOpen(e.currentTarget.open)}
      >
        <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-3 text-sm font-medium text-muted-foreground hover:text-foreground">
          <span><span lang="ja">かな</span> / {t('reader.display.romaji')}</span>
          <ChevronDown className="size-4 transition group-open:rotate-180" />
        </summary>
        {transcriptionsOpen && (
          <div className="divide-y divide-border border-t border-border">
            <TranscriptionRows
              hiragana={fullTranscriptions.hiragana}
              romaji={fullTranscriptions.romaji}
            />
          </div>
        )}
      </details>
      <DictionaryFootnote target={language.target} />
    </Card>
  )
})
