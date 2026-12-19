import { ExternalLink, Info, RotateCcw } from 'lucide-react'
import { memo, useEffect, useMemo, useRef } from 'react'
import { LangText } from '@/components/ui/lang-text'
import { useAnnounce } from '@/components/ui/live-region'
import { useReaderI18n as useI18n, type ReaderTranslationKey } from '../i18n'
import type { Segment } from '../lib/analyze'
import type { Provider } from '../lib/translate'
import type { TranslationErrorCode, TranslationGroup } from '../lib/translationTypes'
import { hiraToKata } from '../lib/japanese'
import { googleCode, toTag, type Language } from '../lib/languages'
import { LanguagePicker, type LanguageChoice } from './LanguagePicker'
import { Badge, Card, CopyButton, Ruby, Skeleton, SpeakButton, ToggleChip } from './ui'

export type DisplayOptions = { furigana: boolean; romaji: boolean }

export const Reading = memo(function Reading({
  segments,
  options,
  selected,
  onSelect,
  className = 'text-2xl sm:text-3xl',
}: {
  segments: Segment[]
  options: DisplayOptions
  selected?: number
  onSelect: (index: number) => void
  className?: string
}) {
  // Words sit on the baseline of their text: furigana can make a word taller above it, and top
  // alignment would push that word's text and romaji below its neighbours'.
  return (
    <p lang="ja" className={`font-hand leading-relaxed ${className} ${options.furigana ? '' : 'no-furigana'}`}>
      {segments.map((s) =>
        s.type === 'word' ? (
          <button
            key={s.index}
            type="button"
            aria-pressed={selected === s.index}
            onClick={() => onSelect(s.index)}
            className={`mx-px mb-2 inline-flex max-w-full scroll-mt-2 flex-col items-center rounded-lg px-1 align-baseline transition hover:bg-primary/10 ${selected === s.index ? 'bg-primary/10' : ''}`}
          >
            <span className="max-w-full break-words leading-[1.9]">
              <Ruby parts={s.furigana} />
            </span>
            {options.romaji && (
              <span className="font-sans text-xs font-medium tracking-wide text-muted-foreground">{s.romaji}</span>
            )}
          </button>
        ) : s.type === 'space' ? (
          <span key={s.index} className="whitespace-pre-wrap">{s.surface}</span>
        ) : (
          <span key={s.index} className="inline-block px-0.5 align-baseline leading-[1.9]">
            {s.surface}
          </span>
        ),
      )}
    </p>
  )
})

export const DisplayControls = memo(function DisplayControls({ text, options, onOptions }: {
  text: string
  options: DisplayOptions
  onOptions: (o: DisplayOptions) => void
}) {
  const { t } = useI18n()
  const furiganaLabel = t('reader.display.furigana')
  const furiganaAriaLabel = furiganaLabel === 'ふりがな' ? 'ふりがな' : `ふりがな (${furiganaLabel})`
  return (
    <div className="flex flex-wrap items-center gap-1">
      <ToggleChip label={furiganaAriaLabel} title={furiganaLabel} pressed={options.furigana} onChange={(furigana) => onOptions({ ...options, furigana })}>
        <span lang="ja" className="font-hand">ふりがな</span>
      </ToggleChip>
      <ToggleChip pressed={options.romaji} onChange={(romaji) => onOptions({ ...options, romaji })}>
        {t('reader.display.romaji')}
      </ToggleChip>
      <SpeakButton text={text} label={t('reader.display.listenText')} />
      <CopyButton text={text} label={t('reader.display.copyText')} />
    </div>
  )
})

export const SentenceView = memo(function SentenceView({ text, segments, options, onOptions, selected, onSelect }: {
  text: string
  segments: Segment[]
  options: DisplayOptions
  onOptions: (o: DisplayOptions) => void
  selected?: number
  onSelect: (index: number) => void
}) {
  return (
    <Card className="p-5 sm:p-6">
      <div className="-mt-2 -mr-2 mb-2 flex justify-end">
        <DisplayControls text={text} options={options} onOptions={onOptions} />
      </div>
      <Reading segments={segments} options={options} selected={selected} onSelect={onSelect} />
    </Card>
  )
})

const PROVIDER_URL: Record<Provider, string> = {
  DeepL: 'https://www.deepl.com/',
}

const TRANSLATION_ERROR_KEYS: Record<TranslationErrorCode, ReaderTranslationKey> = {
  unconfigured: 'reader.translation.unavailable',
  invalid_input: 'reader.translation.errors.invalid_input',
  unsupported_language: 'reader.translation.errors.unsupported_language',
  quota_exceeded: 'reader.translation.errors.quota_exceeded',
  rate_limited: 'reader.translation.errors.rate_limited',
  auth_failed: 'reader.translation.errors.auth_failed',
  timeout: 'reader.translation.errors.timeout',
  unreachable: 'reader.translation.errors.unreachable',
  upstream_error: 'reader.translation.errors.upstream_error',
  empty_response: 'reader.translation.errors.empty_response',
}

export type Translation =
  | { status: 'loading' }
  | { status: 'done'; value: string; provider: Provider; lines?: string[]; groups?: TranslationGroup[] }
  | { status: 'unavailable' }
  | { status: 'error'; code: TranslationErrorCode; retryable?: boolean }

export type LanguageControls = {
  languages: Language[]
  detected?: string
  choice: LanguageChoice
  onChoice: (c: LanguageChoice) => void
  /** The language being translated into, once known. */
  target?: string
}

function externalTranslationUrls(text: string, target?: string) {
  const q = encodeURIComponent(text)
  const to = target ?? 'EN-US'
  return [
    {
      name: 'Google Translate',
      short: 'Google',
      href: `https://translate.google.com/?sl=ja&tl=${googleCode(to)}&op=translate&text=${q}`,
    },
    {
      name: 'DeepL',
      short: 'DeepL',
      href: `https://www.deepl.com/translator#ja/${toTag(to).toLowerCase()}/${q}`,
    },
  ]
}

const DEFAULT_SKELETON = ['95%', '70%']

export const TranslationLinks = memo(function TranslationLinks({ text, target }: { text: string; target?: string }) {
  const { t } = useI18n()
  const urls = useMemo(() => externalTranslationUrls(text, target), [text, target])
  return (
    <div className="flex items-center">
      {urls.map(({ name, short, href }) => (
        <a
          key={name}
          href={href}
          target="_blank"
          rel="noreferrer"
          aria-label={t('reader.translation.openIn', { provider: name! })}
          title={t('reader.translation.openIn', { provider: name! })}
          className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
        >
          {short}
          <ExternalLink className="size-3" />
        </a>
      ))}
    </div>
  )
})

export const ProviderBadge = memo(function ProviderBadge({ provider }: { provider: Provider }) {
  const { t } = useI18n()
  return (
    <a
      href={PROVIDER_URL[provider]}
      target="_blank"
      rel="noreferrer"
      aria-label={t('reader.translation.translatedBy', { provider })}
      title={t('reader.translation.translatedBy', { provider })}
      className="whitespace-nowrap align-[3px]"
    >
      <Badge tone={provider === 'DeepL' ? 'green' : 'neutral'}>{provider}</Badge>
    </a>
  )
})

export const TranslationContent = memo(function TranslationContent({
  translation,
  attribution = true,
  skeleton = DEFAULT_SKELETON,
  text,
  target,
  onRetry,
}: {
  translation?: Translation
  attribution?: boolean
  /** Bar widths shown while the translation is loading. */
  skeleton?: string[]
  text?: string
  target?: string
  onRetry?: () => void
}) {
  const { t } = useI18n()
  const announce = useAnnounce()
  const lastAnnouncedRef = useRef<string | null>(null)
  const translationStatus = translation?.status
  const translationErrorCode = translation?.status === 'error' ? translation.code : undefined

  useEffect(() => {
    if (translationStatus === 'loading') {
      if (lastAnnouncedRef.current !== 'loading') {
        lastAnnouncedRef.current = 'loading'
        announce(t('reader.translation.translating'), 'polite')
      }
      return
    }
    if (translationStatus === 'unavailable') {
      if (lastAnnouncedRef.current !== 'unavailable') {
        lastAnnouncedRef.current = 'unavailable'
        announce(t('reader.translation.unavailable'), 'polite')
      }
      return
    }
    if (translationStatus === 'error' && translationErrorCode) {
      const key = `error:${translationErrorCode}`
      if (lastAnnouncedRef.current !== key) {
        lastAnnouncedRef.current = key
        announce(t(TRANSLATION_ERROR_KEYS[translationErrorCode]), 'assertive')
      }
      return
    }
    lastAnnouncedRef.current = null
  }, [announce, t, translationErrorCode, translationStatus])

  const unavailableUrls = useMemo(
    () => (translation?.status === 'unavailable' && text ? externalTranslationUrls(text, target) : null),
    [translation?.status, text, target],
  )
  return (
    <div className="min-h-7">
      {translation?.status === 'loading' && (
        <div>
          <Skeleton widths={skeleton} className="py-1" />
        </div>
      )}
      {translation?.status === 'done' && (
        <p className="whitespace-pre-line break-words text-lg">
          <LangText lang={target ? toTag(target) : undefined} dir="auto">
            {translation.value}
          </LangText>
          {attribution && <> <ProviderBadge provider={translation.provider} /></>}
        </p>
      )}
      {translation?.status === 'unavailable' && (
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-secondary/60 px-4 py-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
            <Info className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>{t("reader.translation.unavailable")}</span>
          </div>
          {unavailableUrls && (
            <div className="flex flex-wrap items-center gap-2">
              {unavailableUrls.map(({ name, href }) => (
                <a
                  key={name}
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={t("reader.translation.openIn", { provider: name })}
                  title={t("reader.translation.openIn", { provider: name })}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-foreground transition hover:bg-secondary"
                >
                  <span>{name}</span>
                  <ExternalLink className="size-3 text-muted-foreground" aria-hidden="true" />
                </a>
              ))}
            </div>
          )}
        </div>
      )}
      {translation?.status === 'error' && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-2.5 text-sm text-destructive"
        >
          <span>{t(TRANSLATION_ERROR_KEYS[translation.code])}</span>
          {translation.retryable !== false && onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border border-destructive bg-card px-2.5 text-xs font-medium text-foreground transition hover:bg-secondary"
            >
              <RotateCcw className="size-3" aria-hidden="true" />
              {t("reader.spotify.retry")}
            </button>
          )}
        </div>
      )}
    </div>
  )
})

export const TranscriptionRows = memo(function TranscriptionRows({ hiragana, romaji }: { hiragana: string; romaji: string }) {
  const { t } = useI18n()
  const rows = [
    { key: 'hiragana', copyLabel: t('reader.transcription.copyHiragana'), value: hiragana, jp: true },
    { key: 'katakana', copyLabel: t('reader.transcription.copyKatakana'), value: hiraToKata(hiragana), jp: true },
    { key: 'romaji', copyLabel: t('reader.transcription.copyRomaji'), value: romaji, jp: false },
  ]
  return (
    <>
      {rows.map((r) => (
        <div key={r.key} className="flex items-start gap-3 px-5 py-3">
          <p lang={r.jp ? "ja" : undefined} className={`min-w-0 flex-1 whitespace-pre-line break-words pt-0.5 text-muted-foreground ${r.jp ? 'font-hand text-lg' : 'text-base'}`}>
            {r.value}
          </p>
          <CopyButton text={r.value} label={r.copyLabel} />
        </div>
      ))}
    </>
  )
})

export const DictionaryFootnote = memo(function DictionaryFootnote({ target }: { target?: string }) {
  const { t } = useI18n()
  return target && !target.startsWith('EN') ? (
    <p className="px-5 py-2 text-[11px] text-muted-foreground">
      <span className="text-primary">*</span> {t('reader.dictionaryFootnote')}
    </p>
  ) : null
})

export const Transcriptions = memo(function Transcriptions({ text, hiragana, romaji, translation, language, onRetryTranslation }: {
  text: string
  hiragana: string
  romaji: string
  translation?: Translation
  language: LanguageControls
  onRetryTranslation?: () => void
}) {
  const { t } = useI18n()
  return (
    <Card className="divide-y divide-border">
      <div className="space-y-2.5 px-5 py-3.5">
        <div className="-mx-2.5 flex flex-wrap items-center justify-between gap-1">
          <LanguagePicker {...language} />
          <div className="flex items-center">
            {translation?.status !== 'unavailable' && <TranslationLinks text={text} target={language.target} />}
            {translation?.status === 'done' && <CopyButton text={translation.value} label={t("reader.translation.copy")} />}
          </div>
        </div>
        <TranslationContent
          translation={translation}
          text={text}
          target={language.target}
          onRetry={onRetryTranslation}
        />
      </div>
      <TranscriptionRows hiragana={hiragana} romaji={romaji} />
      <DictionaryFootnote target={language.target} />
    </Card>
  )
})
