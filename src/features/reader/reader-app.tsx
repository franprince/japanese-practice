'use client'
// Nihongo Rubi's reader, ported from github.com/franprince/nihongo-traductor and restyled for the notebook themes.
import dynamic from 'next/dynamic'
import { LiveRegion, useAnnounce } from "@/components/ui/live-region"
import { RadioOptionGroup } from "@/components/ui/radio-option-group"
import { BookOpen, ClipboardPaste, Clock, ExternalLink, LoaderCircle, Music, PanelRightClose, RotateCcw, X } from 'lucide-react'
import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useReaderI18n, type ReaderTranslationKey } from './i18n'
import { writeJson } from '@/lib/safe-storage'
import { JapaneseTextarea, type TextChangeSource } from './components/JapaneseTextarea'
import { ActiveKanji } from './components/active-kanji'
import { targetOf, type LanguageChoice } from './components/LanguagePicker'
import type { DisplayOptions, Translation } from './components/SentenceView'
import { StudyBridgeBar, type StudyBridgeSource } from './components/StudyBridgeBar'
import { Card, IconButton, Skeleton, ToggleChip } from './components/ui'
import type { ReadingLine, Segment } from './lib/analyze'
import { getKanji, loadCore, loadRest, searchEnglishAsync, wordCount, type Meta, type Word } from './lib/dictionary'
import { hasJapanese, looksLikeRomaji, romajiToKana } from './lib/japanese'
import { detectLanguages, hasCachedLanguages, readCachedLanguages, type DetectedLanguages } from './lib/languages'
import {
  classifySpotifyInput,
  parseSpotifyLink,
  type SpotifyErrorCode,
  type SpotifyInfo,
  type SpotifyLink,
} from './lib/spotify-link'
import {
  DEFAULT_DISPLAY_OPTIONS,
  DEFAULT_HISTORY,
  DEFAULT_IME,
  DEFAULT_KANJI_OPEN,
  DEFAULT_LANGUAGE_CHOICE,
  READER_STORAGE_KEYS,
  readDisplayOptions,
  readIme,
  readKanjiOpen,
  readLanguageChoice,
  readReaderHistory,
} from './lib/storage'
import { tokenize, warmUp } from './lib/tokenizer'
import type { TranslationErrorCode } from './lib/translationTypes'
import { createDebouncedUrlSync, parseMode, type Mode } from './lib/url-sync'

const KanjiSheet = dynamic(
  () => import('./components/KanjiSheet').then((m) => m.KanjiSheet),
  { ssr: false },
)
const KanjiDetails = dynamic(
  () => import('./components/KanjiDetails').then((m) => m.KanjiDetails),
  { ssr: false },
)
const LyricsView = dynamic(
  () => import('./components/LyricsView').then((m) => m.LyricsView),
  { ssr: false },
)
const SentenceView = dynamic(
  () => import('./components/SentenceView').then((m) => m.SentenceView),
  { ssr: false },
)
const Transcriptions = dynamic(
  () => import('./components/SentenceView').then((m) => m.Transcriptions),
  { ssr: false },
)
const EntryCard = dynamic(
  () => import('./components/WordCard').then((m) => m.EntryCard),
  { ssr: false },
)
const KanjiHint = dynamic(
  () => import('./components/WordCard').then((m) => m.KanjiHint),
  { ssr: false },
)
const SegmentCard = dynamic(
  () => import('./components/WordCard').then((m) => m.SegmentCard),
  { ssr: false },
)

const MODES: { id: Mode; labelKey: ReaderTranslationKey }[] = [
  { id: 'auto', labelKey: 'reader.mode.auto' },
  { id: 'japanese', labelKey: 'reader.mode.japanese' },
  { id: 'romaji', labelKey: 'reader.mode.romaji' },
  { id: 'english', labelKey: 'reader.mode.english' },
]

export type LyricsState =
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'error'; code: SpotifyErrorCode }
  | { status: 'done'; text: string }

export type SpotifyState =
  | { status: 'loading'; link: SpotifyLink }
  | { status: 'error'; link: SpotifyLink; code: SpotifyErrorCode }
  | ({ status: 'done'; link: SpotifyLink; lyrics?: LyricsState } & SpotifyInfo)

const SPOTIFY_ERROR_KEYS: Record<SpotifyErrorCode, ReaderTranslationKey> = {
  invalid_link: 'reader.spotify.errors.invalid_link',
  not_found: 'reader.spotify.errors.not_found',
  load_failed: 'reader.spotify.errors.load_failed',
  parse_failed: 'reader.spotify.errors.parse_failed',
  rate_limited: 'reader.spotify.errors.rate_limited',
  lyrics_unsupported: 'reader.spotify.errors.lyrics_unsupported',
  lyrics_unavailable: 'reader.spotify.errors.lyrics_unavailable',
  lyrics_failed: 'reader.spotify.errors.lyrics_failed',
}

type Result =
  | {
      kind: 'analysis'
      text: string
      segments: Segment[]
      lines: ReadingLine[]
      lyrics: boolean
      transcriptions?: { hiragana: string; romaji: string }
    }
  | { kind: 'english'; query: string; words: Word[] }

const EMPTY_LINES: ReadingLine[] = []

const EXAMPLE_SONG_URL = 'https://open.spotify.com/track/2hoKhipu6bG2FpYDXLUk7v'
const EXAMPLE_ENGLISH_QUERY = 'to remember'

// `label` / `labelKey` is what the chip shows when the value itself would be unreadable or needs locale context.
const EXAMPLES: { value: string; label?: string; labelKey?: ReaderTranslationKey }[] = [
  { value: '私は昨日、図書館で日本語の本を読んでいました。' },
  { value: EXAMPLE_SONG_URL, label: '花鬘' },
  { value: 'watashi wa sushi ga tabetai desu' },
  { value: EXAMPLE_ENGLISH_QUERY, labelKey: 'reader.example.english' },
]

const LOADING_TRANSLATION: Translation = { status: 'loading' }
const UNAVAILABLE_TRANSLATION: Translation = { status: 'unavailable' }

const WIDE_QUERY = '(min-width: 1024px)'
function subscribeWide(notify: () => void) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
  const mq = window.matchMedia(WIDE_QUERY)
  mq.addEventListener('change', notify)
  return () => mq.removeEventListener('change', notify)
}
const getWideSnapshot = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(WIDE_QUERY).matches : false
const getWideServerSnapshot = () => false

function detect(text: string): Exclude<Mode, 'auto'> {
  if (hasJapanese(text)) return 'japanese'
  return looksLikeRomaji(text) ? 'romaji' : 'english'
}

function normalizeForJapanese(
  raw: string,
  resolved: Exclude<Mode, 'auto'>,
  japaneseGlyphs: (text: string) => string,
): string {
  const normalized = japaneseGlyphs(raw)
  return resolved === 'romaji' ? romajiToKana(normalized) : normalized
}

function sameDetectedLanguages(a: DetectedLanguages | undefined, b: DetectedLanguages): boolean {
  if (!a) return false
  if (a === b) return true
  return (
    a.detected === b.detected &&
    a.translationConfigured === b.translationConfigured &&
    a.languages.length === b.languages.length &&
    a.languages.every((item, index) => item.code === b.languages[index]?.code && item.name === b.languages[index]?.name)
  )
}

export default function ReaderApp({ title }: { title: string }) {
  const { t, lang } = useReaderI18n()
  const [hydratedSynced, setHydratedSynced] = useState(false)
  const [text, setText] = useState('')
  const [mode, setMode] = useState<Mode>('auto')
  const [fromModule, setFromModule] = useState<StudyBridgeSource | undefined>(undefined)
  const [meta, setMeta] = useState<Meta>()
  const [tokenizerReady, setTokenizerReady] = useState(false)
  const [loadError, setLoadError] = useState<ReaderTranslationKey>()
  const [bootAttempt, setBootAttempt] = useState(0)
  const [dictVersion, setDictVersion] = useState(0)
  const [rawResult, setResult] = useState<Result>()
  const [analysisError, setAnalysisError] = useState<ReaderTranslationKey>()
  const [analysisRetry, setAnalysisRetry] = useState(0)
  const [rawBusy, setBusy] = useState(false)
  const [kanji, setKanji] = useState<string>()
  const [linkKanji, setLinkKanji] = useState<string>()
  // Song mode can fold the kanji panel away to give the lyrics the full width.
  const [kanjiOpen, setKanjiOpen] = useState(DEFAULT_KANJI_OPEN)
  const [selected, setSelected] = useState<number>()
  const [options, setOptions] = useState<DisplayOptions>(DEFAULT_DISPLAY_OPTIONS)
  const [history, setHistory] = useState<string[]>(DEFAULT_HISTORY)
  const [chipTab, setChipTab] = useState<'examples' | 'recent'>('recent')
  const clearHistory = () => {
    setHistory([])
    writeJson(READER_STORAGE_KEYS.history, [])
  }
  const showingRecent = history.length > 0 && chipTab === 'recent'
  const [spotify, setSpotify] = useState<SpotifyState>()
  const [spotifyRetry, setSpotifyRetry] = useState(0)
  const [translated, setTranslated] = useState<{ source: string; target: string; value: Translation }>()
  const [translationRetry, setTranslationRetry] = useState(0)
  const [langs, setLangs] = useState<DetectedLanguages>()
  const [pasteFeedback, setPasteFeedback] = useState<string>()
  const pasteTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const [choice, setChoice] = useState<LanguageChoice>(DEFAULT_LANGUAGE_CHOICE)
  const target = targetOf(choice, langs?.detected, lang)
  const run = useRef(0)
  const changeSource = useRef<TextChangeSource>('typing')
  // The input method turns typed romaji into kana as it is typed, like a Japanese keyboard.
  const [ime, setIme] = useState(DEFAULT_IME)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const spotifyHintId = useId()

  // Hydrate browser-only URL parameters, stored preferences, and cached languages once after mount.
  useEffect(() => {
    const initial = new URLSearchParams(window.location.search)
    const initialQuery = initial.get('q')
    const initialMode = parseMode(initial.get('m'))
    const initialFrom = initial.get('from')
    const initialKanji = initial.get('kanji')?.trim()
    const cachedLangs = readCachedLanguages()
    /* eslint-disable react-hooks/set-state-in-effect */
    if (initialQuery) {
      changeSource.current = 'discrete'
      setText(initialQuery)
    }
    if (initialMode !== 'auto') {
      changeSource.current = 'discrete'
      setMode(initialMode)
    }
    if (initialFrom === 'words' || initialFrom === 'kanji') setFromModule(initialFrom)
    if (initialKanji && [...initialKanji].length === 1) setLinkKanji(initialKanji)
    setKanjiOpen(readKanjiOpen())
    setOptions(readDisplayOptions())
    setHistory(readReaderHistory())
    setChoice(readLanguageChoice())
    if (cachedLangs) setLangs(cachedLangs)
    setIme(readIme())
    setHydratedSynced(true)
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [])
  // A ?kanji= link is only honoured once the dictionary knows the character.
  const knownLinkKanji = useMemo(() => {
    void dictVersion
    return linkKanji && getKanji(linkKanji) ? linkKanji : undefined
  }, [linkKanji, dictVersion])
  const shownKanji = kanji ?? knownLinkKanji

  const retryLoad = () => {
    changeSource.current = 'discrete'
    setLoadError(undefined)
    setBootAttempt((n) => n + 1)
  }

  const handleModeChange = useCallback((next: Mode) => {
    changeSource.current = 'discrete'
    setMode(next)
  }, [])

  const selectDiscreteText = useCallback((next: string) => {
    changeSource.current = 'discrete'
    setText(next)
  }, [])

  const updateOptions = useCallback((next: DisplayOptions) => {
    setOptions(next)
    writeJson(READER_STORAGE_KEYS.display, next)
  }, [])
  const updateKanjiOpen = useCallback((next: boolean) => {
    setKanjiOpen(next)
    writeJson(READER_STORAGE_KEYS.kanjiOpen, next)
  }, [])
  const updateChoice = useCallback((next: LanguageChoice) => {
    setChoice(next)
    // Only the mode is kept for "auto", so the language follows the visitor's country.
    writeJson(READER_STORAGE_KEYS.translateTo, next)
  }, [])

  const toggleIme = () => {
    const next = !ime
    // Kana typed with it on is Japanese, so a Romaji or English tab would read it wrongly.
    if (next && (mode === 'romaji' || mode === 'english')) handleModeChange('auto')
    setIme(next)
    writeJson(READER_STORAGE_KEYS.ime, next)
    textarea.current?.focus()
  }

  useEffect(() => {
    if (!hydratedSynced) return
    const skipLocale = choice.mode !== 'auto'
    if (hasCachedLanguages({ skipLocale })) return
    let cancelled = false
    detectLanguages({ skipLocale }).then((next) => {
      if (!cancelled) {
        setLangs((current) => (sameDetectedLanguages(current, next) ? current : next))
      }
    })
    return () => {
      cancelled = true
    }
  }, [hydratedSynced, choice.mode])


  const resolved = mode === 'auto' ? detect(text) : mode
  const input = text.trim()
  const spotifyInput = useMemo(() => classifySpotifyInput(input), [input])
  const spotifyLink = spotifyInput.status === 'valid' ? spotifyInput.link : undefined
  const invalidSpotify =
    spotifyInput.status === 'shortened' || spotifyInput.status === 'malformed'
      ? spotifyInput.status
      : undefined
  // Empty input or a Spotify link (valid or invalid) shows no analysis; derived here rather than reset from an effect.
  const suppressAnalysis = !input || Boolean(spotifyLink) || Boolean(invalidSpotify)
  const needsDictionary = ime || Boolean(linkKanji) || Boolean(kanji) || !suppressAnalysis
  const needsTokenizer = ime || (Boolean(input) && !spotifyLink && !invalidSpotify && resolved !== 'english')
  // In Auto mode, the tab of the detected input type is tinted.
  const detected = mode === 'auto' && input && !spotifyLink && !invalidSpotify ? resolved : undefined

  // Defer dictionary bootstrap until analysis, kanji inspection, or the Japanese IME is active.
  useEffect(() => {
    if (!needsDictionary || meta) return
    let cancelled = false
    loadCore()
      .then((m) => {
        if (cancelled) return
        setMeta(m)
        setDictVersion((v) => v + 1)
      })
      .catch(() => {
        if (!cancelled) setLoadError('reader.dictionaryFailed')
      })
    return () => {
      cancelled = true
    }
  }, [needsDictionary, meta, bootAttempt])

  useEffect(() => {
    if (!meta || meta.restCount === 0) return
    let cancelled = false
    loadRest()
      .then((n) => {
        if (!cancelled && n) setDictVersion((v) => v + 1)
      })
      .catch(() => {
        if (!cancelled) setLoadError('reader.dictionaryFailed')
      })
    return () => {
      cancelled = true
    }
  }, [meta, bootAttempt])

  // Defer Kuromoji worker initialization until Japanese/romaji input or the Japanese IME is active.
  useEffect(() => {
    if (!needsTokenizer || tokenizerReady) return
    let cancelled = false
    warmUp()
      .then(() => {
        if (!cancelled) setTokenizerReady(true)
      })
      .catch(() => {
        if (!cancelled) setLoadError('reader.analyzerFailed')
      })
    return () => {
      cancelled = true
    }
  }, [needsTokenizer, tokenizerReady, bootAttempt])

  // A pasted Spotify link is replaced by the title of the song, album or playlist; a song's lyrics load on request.
  useEffect(() => {
    if (!spotifyLink) return
    const controller = new AbortController()
    import('./lib/spotify')
      .then(async ({ fetchSpotifyInfo, SpotifyError }) => {
        if (controller.signal.aborted) return
        try {
          const info = await fetchSpotifyInfo(spotifyLink, controller.signal)
          if (controller.signal.aborted) return
          setSpotify({ status: 'done', link: spotifyLink, ...info })
          changeSource.current = 'discrete'
          setText(info.title)
        } catch (err) {
          if (!controller.signal.aborted) {
            if (!(err instanceof SpotifyError)) console.error('Unexpected Spotify details error', err)
            const code: SpotifyErrorCode = err instanceof SpotifyError ? err.code : 'load_failed'
            setSpotify({ status: 'error', link: spotifyLink, code })
          }
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          console.error('Failed to load Spotify module', err)
          setSpotify({ status: 'error', link: spotifyLink, code: 'load_failed' })
        }
      })
    return () => controller.abort()
  }, [spotifyLink, spotifyRetry])

  const lyricsRequest = useRef<AbortController | undefined>(undefined)
  useEffect(() => () => lyricsRequest.current?.abort(), [])
  const handleTextChange = useCallback((next: string, source: TextChangeSource = 'typing') => {
    changeSource.current = source
    setText(next)
    const trimmed = next.trim()
    if (!trimmed) {
      lyricsRequest.current?.abort()
      setSpotify(undefined)
    } else {
      const next = classifySpotifyInput(trimmed)
      if (next.status === 'valid') {
        lyricsRequest.current?.abort()
        setSpotify((current) =>
          !current || current.link.url !== next.link.url
            ? undefined
            : current.status === 'done' && current.lyrics?.status === 'loading'
              ? { ...current, lyrics: undefined }
              : current,
        )
      }
    }
  }, [])
  const dismissSpotify = useCallback(() => {
    lyricsRequest.current?.abort()
    setSpotify(undefined)
    if (spotifyLink) setText('')
  }, [spotifyLink])
  const requestLyrics = (link: SpotifyLink, requestedFrom: string) => {
    lyricsRequest.current?.abort()
    const controller = new AbortController()
    lyricsRequest.current = controller
    // Later results only land while the card still shows this song.
    const update = (lyrics: LyricsState) => {
      if (controller.signal.aborted) return
      setSpotify((s) => (s?.status === 'done' && s.link.url === link.url ? { ...s, lyrics } : s))
    }
    update({ status: 'loading' })
    import('./lib/spotify')
      .then(async ({ fetchSpotifyLyrics, SpotifyError }) => {
        if (controller.signal.aborted) return
        try {
          const text = await fetchSpotifyLyrics(link, controller.signal)
          if (controller.signal.aborted) return
          update(text ? { status: 'done', text } : { status: 'missing' })
          // Swap the current text for the lyrics unless the visitor has edited it again meanwhile.
          if (text) {
            setText((current) => {
              if (current.trim() !== requestedFrom) return current
              changeSource.current = 'discrete'
              return text
            })
          }
        } catch (err) {
          if (!controller.signal.aborted) {
            if (!(err instanceof SpotifyError)) console.error('Unexpected Spotify lyrics error', err)
            const code: SpotifyErrorCode = err instanceof SpotifyError ? err.code : 'lyrics_failed'
            update({ status: 'error', code })
          }
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          console.error('Failed to load Spotify module', err)
          update({ status: 'error', code: 'lyrics_failed' })
        }
      })
  }

  const result = suppressAnalysis ? undefined : rawResult
  const visibleAnalysisError = suppressAnalysis ? undefined : analysisError
  const busy = rawBusy && !suppressAnalysis
  const spotifyView: SpotifyState | undefined =
    spotifyLink && spotify?.link.url !== spotifyLink.url ? { status: 'loading', link: spotifyLink } : spotify

  // Prefetch only the relevant post-submission chunks when the user begins typing or ?q= hydrates.
  const hasMultipleLines = useMemo(
    () => input.split(/\r\n?|\n/).filter((line) => line.trim()).length > 1,
    [input],
  )
  useEffect(() => {
    if (suppressAnalysis) return
    if (resolved === 'english') {
      import('./components/WordCard').catch(() => {})
      return
    }
    import('./lib/glyph-normalize').catch(() => {})
    import('./lib/analyze').catch(() => {})
    if (hasMultipleLines) {
      import('./components/LyricsView').catch(() => {})
    } else {
      import('./components/SentenceView').catch(() => {})
      import('./components/WordCard').catch(() => {})
    }
  }, [suppressAnalysis, resolved, hasMultipleLines])

  // Normalize Japanese/romaji text synchronously for translation without waiting on Kuromoji or JMdict.
  const rawTranslateInput = !suppressAnalysis && resolved !== 'english'
    ? input.replace(/\r\n?/g, '\n')
    : undefined
  const translateText = useMemo(() => {
    if (!rawTranslateInput) return undefined
    return resolved === 'romaji' ? romajiToKana(rawTranslateInput) : rawTranslateInput
  }, [rawTranslateInput, resolved])

  // Analyze shortly after typing stops; discrete actions run immediately once assets are ready.
  useEffect(() => {
    const id = ++run.current
    if (suppressAnalysis) return
    if (!dictVersion || (resolved !== 'english' && !tokenizerReady)) return
    let cancelled = false
    const delay = changeSource.current === 'discrete' ? 0 : 280
    const timer = setTimeout(async () => {
      if (cancelled || id !== run.current) return
      setBusy(true)
      setAnalysisError(undefined)
      try {
        let next: Result
        if (resolved === 'english') {
          const words = await searchEnglishAsync(input)
          if (cancelled || id !== run.current) return
          next = { kind: 'english', query: input, words }
        } else {
          const [{ japaneseGlyphs }, { analyze, readingLines, transcriptions }] = await Promise.all([
            import('./lib/glyph-normalize'),
            import('./lib/analyze'),
          ])
          if (cancelled || id !== run.current) return
          const source = normalizeForJapanese(rawTranslateInput!, resolved, japaneseGlyphs)
          const tokens = await tokenize(source)
          if (cancelled || id !== run.current) return
          const segments = analyze(tokens)
          const lines = readingLines(segments)
          const lyrics = lines.filter((line) => line.text.trim()).length > 1
          next = {
            kind: 'analysis',
            text: source,
            segments,
            lines,
            lyrics,
            transcriptions: lyrics ? undefined : transcriptions(segments),
          }
        }
        if (!cancelled && id === run.current) {
          setResult(next)
          setAnalysisError(undefined)
          setSelected(undefined)
        }
      } catch {
        if (!cancelled && id === run.current) {
          setResult(undefined)
          setAnalysisError('reader.analysisFailed')
        }
      } finally {
        if (!cancelled && id === run.current) setBusy(false)
      }
    }, delay)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [input, rawTranslateInput, suppressAnalysis, resolved, dictVersion, tokenizerReady, analysisRetry])

  // Translate in parallel with analysis; debounce typing to protect the free quota, but run discrete actions immediately.
  const lines = result?.kind === 'analysis' ? result.lines : EMPTY_LINES
  const lyrics = result?.kind === 'analysis' ? result.lyrics : false
  const resultText = result?.kind === 'analysis' ? result.text : undefined
  const translationConfigured = langs?.translationConfigured
  const translation: Translation | undefined =
    !resultText || !target
      ? undefined
      : translationConfigured === false
        ? UNAVAILABLE_TRANSLATION
        : translated && translated.source === resultText && translated.target === target
          ? translated.value
          : LOADING_TRANSLATION
  const lastTranslated = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (!translateText || !rawTranslateInput) {
      lastTranslated.current = undefined
      return
    }
    if (!target || translationConfigured !== true) return
    const controller = new AbortController()
    const publish = (value: Translation, source: string) => {
      if (controller.signal.aborted) return
      setTranslated({ source, target, value })
    }
    // Wait only when typing new text; discrete actions, language switches, and retries start immediately.
    const delay = changeSource.current === 'discrete' || translateText === lastTranslated.current ? 0 : 900
    lastTranslated.current = translateText
    const timer = setTimeout(() => {
      Promise.all([import('./lib/glyph-normalize'), import('./lib/translate')])
        .then(async ([{ japaneseGlyphs }, { translate, translateLines, TranslationError }]) => {
          if (controller.signal.aborted) return
          const source = normalizeForJapanese(rawTranslateInput, resolved, japaneseGlyphs)
          const sourceLines = source.split('\n')
          const isMultiLine = sourceLines.filter((line) => line.trim()).length > 1
          try {
            const { text, provider, lines: translatedLines, groups } = await (isMultiLine
              ? translateLines(sourceLines, target, controller.signal)
              : translate(source, target, controller.signal))
            publish({ status: 'done', value: text, provider, lines: translatedLines, groups }, source)
          } catch (err) {
            if (controller.signal.aborted) return
            if (err instanceof TranslationError && err.code === 'unconfigured') {
              publish(UNAVAILABLE_TRANSLATION, source)
              return
            }
            if (!(err instanceof TranslationError)) {
              console.error('Unexpected translation error', err)
            }
            const code: TranslationErrorCode =
              err instanceof TranslationError && err.code ? err.code : 'upstream_error'
            const retryable = err instanceof TranslationError ? err.retryable : true
            publish({ status: 'error', code, retryable }, source)
          }
        })
        .catch(async (err) => {
          if (controller.signal.aborted) return
          console.error('Failed to load translation module', err)
          // Key the error by the same normalized text the analysis shows, so the retry card appears
          // instead of an endless loading state when glyph normalization changes the text.
          const source = await import('./lib/glyph-normalize').then(
            ({ japaneseGlyphs }) => normalizeForJapanese(rawTranslateInput, resolved, japaneseGlyphs),
            () => translateText,
          )
          publish({ status: 'error', code: 'upstream_error', retryable: true }, source)
        })
    }, delay)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [rawTranslateInput, translateText, resolved, target, translationConfigured, translationRetry])

  const retryTranslation = useCallback(() => {
    changeSource.current = 'discrete'
    setTranslated(undefined)
    setTranslationRetry((n) => n + 1)
  }, [])

  // Keep the URL shareable (debounced and byte-capped) and remember finished queries.
  const urlSync = useMemo(() => createDebouncedUrlSync(), [])
  useEffect(() => {
    if (!hydratedSynced) return
    urlSync.schedule(input, mode, { kanji: shownKanji, from: fromModule })
    return () => urlSync.cancel()
  }, [hydratedSynced, urlSync, input, mode, shownKanji, fromModule])

  useEffect(() => {
    if (!hydratedSynced || suppressAnalysis) return
    const timer = setTimeout(() => {
      setHistory((h) => {
        const next = [input, ...h.filter((x) => x !== input)].slice(0, 8)
        writeJson(READER_STORAGE_KEYS.history, next)
        return next
      })
    }, 2500)
    return () => clearTimeout(timer)
  }, [hydratedSynced, input, suppressAnalysis])

  const selectWord = useCallback((index: number) => {
    setSelected(index)
    document.getElementById(`word-${index}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [])
  const toggleSelected = useCallback((index: number) => {
    setSelected((current) => (current === index ? undefined : index))
  }, [])
  const openKanji = useCallback((char: string) => {
    setKanji(char)
    updateKanjiOpen(true)
  }, [updateKanjiOpen])
  const showKanjiPanel = useCallback(() => updateKanjiOpen(true), [updateKanjiOpen])
  const hideKanjiPanel = useCallback(() => updateKanjiOpen(false), [updateKanjiOpen])
  const closeKanji = useCallback(() => {
    setKanji(undefined)
    setLinkKanji(undefined)
  }, [])

  const words = useMemo(
    () => (result?.kind === 'analysis' ? result.segments.filter((s) => s.type === 'word') : []),
    [result],
  )
  const sentenceTranscriptions = result?.kind === 'analysis' ? result.transcriptions : undefined
  const loading = !loadError && ((needsDictionary && !meta) || (needsTokenizer && !tokenizerReady))
  const showInputSpinner = loading || busy || spotifyView?.status === 'loading'
  const liveStatus = loading
    ? t('reader.loadingDictionary')
    : busy
      ? t('reader.working')
      : null
  // Unsuppressed input with no result or error yet is waiting on the dictionary, the tokenizer, the debounce or the analysis itself.
  const showAnalysisLoading = !suppressAnalysis && !result && !loadError && !visibleAnalysisError
  const announce = useAnnounce()
  const noMatches = result?.kind === 'english' && result.words.length === 0
  useEffect(() => {
    if (noMatches) {
      announce(`${t('reader.englishEmpty.title')}. ${t('reader.englishEmpty.description')}`)
    }
  }, [announce, noMatches, t])
  const prevInvalidSpotify = useRef<typeof invalidSpotify>(undefined)
  useEffect(() => {
    if (invalidSpotify && invalidSpotify !== prevInvalidSpotify.current) {
      const titleKey =
        invalidSpotify === 'shortened'
          ? 'reader.spotify.invalid.shortenedTitle'
          : 'reader.spotify.invalid.malformedTitle'
      const descKey =
        invalidSpotify === 'shortened'
          ? 'reader.spotify.invalid.shortenedDescription'
          : 'reader.spotify.invalid.malformedDescription'
      announce(`${t(titleKey)}. ${t(descKey)}`)
    }
    prevInvalidSpotify.current = invalidSpotify
  }, [announce, invalidSpotify, t])
  const prevLoadError = useRef<ReaderTranslationKey | undefined>(undefined)
  useEffect(() => {
    if (loadError && loadError !== prevLoadError.current) {
      announce(t(loadError), 'assertive')
    }
    prevLoadError.current = loadError
  }, [announce, loadError, t])
  const prevAnalysisError = useRef<ReaderTranslationKey | undefined>(undefined)
  useEffect(() => {
    if (visibleAnalysisError && visibleAnalysisError !== prevAnalysisError.current) {
      announce(t(visibleAnalysisError), 'assertive')
    }
    prevAnalysisError.current = visibleAnalysisError
  }, [announce, visibleAnalysisError, t])

  const language = useMemo(
    () => ({ languages: langs?.languages ?? [], detected: langs?.detected, choice, onChoice: updateChoice, target }),
    [langs, choice, updateChoice, target],
  )

  // Wide screens keep the kanji in a side panel; narrow ones open it as a sheet.
  const wide = useSyncExternalStore(subscribeWide, getWideSnapshot, getWideServerSnapshot)
  // Recomputed when result or dictionary version changes: getKanji only answers once the dictionary has loaded.
  const firstKanji = useMemo(() => {
    void dictVersion
    return result?.kind === 'analysis'
      ? [...result.text].find((c) => getKanji(c))
      : result?.kind === 'english'
        ? [...(result.words[0]?.kanji[0] ?? '')].find((c) => getKanji(c))
        : undefined
  }, [result, dictVersion])
  const panelKanji = shownKanji ?? firstKanji
  useEffect(() => {
    const targetKanji = panelKanji ?? linkKanji
    if (!targetKanji) return
    if (wide) {
      import('./components/KanjiDetails').catch(() => {})
    } else {
      import('./components/KanjiSheet').catch(() => {})
    }
  }, [wide, panelKanji, linkKanji])
  const folded = lyrics && !kanjiOpen
  useEffect(() => () => clearTimeout(pasteTimer.current), [])
  const showPasteFeedback = (message: string) => {
    clearTimeout(pasteTimer.current)
    setPasteFeedback(message)
    announce(message)
    pasteTimer.current = setTimeout(() => setPasteFeedback(undefined), 3000)
  }
  const paste = () => {
    if (!navigator.clipboard?.readText) {
      showPasteFeedback(t("reader.pasteUnavailable"))
      return
    }
    navigator.clipboard.readText().then(
      (value) => {
        if (value) {
          handleTextChange(value, 'discrete')
          clearTimeout(pasteTimer.current)
          setPasteFeedback(undefined)
        } else {
          showPasteFeedback(t("reader.pasteEmpty"))
        }
      },
      () => showPasteFeedback(t("reader.pasteBlocked")),
    )
  }

  return (
    <div className="reader" lang={lang}>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          {lang !== 'ja' && <p lang="ja" className="font-hand text-lg text-primary">ルビ · 読む</p>}
          <h1 className="font-hand text-3xl font-semibold leading-tight tracking-[-0.02em] sm:text-[40px]">{title}</h1>
        </div>
        <RadioOptionGroup<Mode>
          className="seg-switch"
          ariaLabel={t('reader.inputType')}
          value={mode}
          onValueChange={handleModeChange}
          options={MODES.map(m => ({
            value: m.id,
            detected: detected === m.id,
            content: <>
              {t(m.labelKey)}
              {detected === m.id && <>
                <span aria-hidden="true" className="seg-detected-dot" />
                <span className="sr-only"> ({t('reader.detected')})</span>
              </>}
            </>,
          }))}
        />
      </div>

      <div className="space-y-5">
          <Card className={`overflow-hidden ${invalidSpotify ? 'border-primary/60' : ''}`}>
            {loading && (
              <div className="h-0.5 overflow-hidden bg-primary/10" role="progressbar" aria-label={t('reader.loadingDictionary')}>
                <div className="h-full w-1/3 motion-safe:animate-[slide_1.1s_ease-in-out_infinite] bg-primary" />
              </div>
            )}
            <div className="relative">
              <JapaneseTextarea
                textareaRef={textarea}
                ime={ime}
                value={text}
                onValueChange={handleTextChange}
                placeholder={t("reader.inputPlaceholder")}
                aria-label={t('reader.inputLabel')}
                rows={3}
                spellCheck={false}
                lang="ja"
                aria-invalid={invalidSpotify ? true : undefined}
                aria-describedby={invalidSpotify ? spotifyHintId : undefined}
                className="block min-h-28 w-full resize-y bg-transparent px-6 py-5 pr-12 font-hand text-[22px] leading-relaxed placeholder:text-base placeholder:text-muted-foreground focus:outline-none sm:text-[26px] sm:placeholder:text-lg"
              />
              <LiveRegion className="sr-only">{liveStatus}</LiveRegion>
              {showInputSpinner && (
                <LoaderCircle aria-hidden="true" className="pointer-events-none absolute top-4 right-4 size-4 motion-safe:animate-spin text-muted-foreground" />
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-border bg-background/50 px-3.5 py-2.5">
              <button type="button" onClick={paste} aria-label={t('reader.paste')} title={t('reader.paste')} className="reader-tool-button">
                <ClipboardPaste className="size-[18px]" />
              </button>
              {pasteFeedback && (
                <span className="text-xs text-destructive">
                  {pasteFeedback}
                </span>
              )}
              {text && (
                <button type="button" onClick={() => handleTextChange('', 'discrete')} aria-label={t('reader.clear')} title={t('reader.clear')} className="reader-tool-button">
                  <X className="size-[18px]" />
                </button>
              )}
              {!input && history.length > 0 && (
                <div
                  role="group"
                  aria-label={t("reader.suggestions")}
                  className="inline-flex shrink-0 items-center rounded-full border border-border bg-secondary/70 p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={!showingRecent}
                    onClick={() => setChipTab('examples')}
                    className={`rounded-full px-3 py-1 text-xs transition-colors ${
                      !showingRecent ? 'bg-foreground font-semibold text-card' : 'font-medium text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {t("reader.examples")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={showingRecent}
                    onClick={() => setChipTab('recent')}
                    className={`rounded-full px-3 py-1 text-xs transition-colors ${
                      showingRecent ? 'bg-foreground font-semibold text-card' : 'font-medium text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {t("reader.recent")}
                  </button>
                </div>
              )}
              {!input && (showingRecent ? history.map((value) => ({ value, label: undefined, labelKey: undefined })) : EXAMPLES).slice(0, 6).map((ex) => (
                <button
                  key={ex.value}
                  type="button"
                  onClick={() => handleTextChange(ex.value, 'discrete')}
                  className="inline-flex max-w-full items-center gap-1.5 truncate rounded-full border border-border bg-card px-3 py-1 font-hand text-sm text-muted-foreground transition hover:border-primary hover:text-primary"
                >
                  {showingRecent && <Clock className="size-3 shrink-0" />}
                  {parseSpotifyLink(ex.value) && <Music className="size-3 shrink-0 text-[#1db954]" />}
                  <span lang={!ex.labelKey && hasJapanese(ex.label ?? ex.value) ? "ja" : undefined} className="truncate">{ex.labelKey ? t(ex.labelKey) : (ex.label ?? ex.value)}</span>
                </button>
              ))}
              {!input && showingRecent && (
                <button
                  type="button"
                  onClick={clearHistory}
                  title={t("reader.clearHistory")}
                  className="inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-medium text-muted-foreground transition hover:bg-secondary hover:text-foreground"
                >
                  {t("reader.clear")}
                </button>
              )}
              <button
                type="button"
                onClick={toggleIme}
                aria-pressed={ime}
                className={`ml-auto inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  ime
                    ? 'border-primary bg-primary-soft text-primary-soft-foreground hover:bg-primary-soft'
                    : 'border-border bg-card text-muted-foreground hover:border-primary hover:text-foreground'
                }`}
              >
                <span lang="ja" aria-hidden="true" className="text-sm leading-none">あ</span>
                <span>{t("reader.ime.label")}</span>
              </button>
            </div>
            {ime && (
              <div className="border-t border-border/60 bg-background/40 px-4 py-2">
                <p className="text-xs text-muted-foreground">
                  {t("reader.ime.instructions")}
                </p>
              </div>
            )}
          </Card>

          {invalidSpotify && (
            <div className="rounded-2xl border border-primary/35 bg-primary/5 px-5 py-4 shadow-sm">
              <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                <div className="flex items-start gap-3.5">
                  <span
                    aria-hidden="true"
                    className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full border border-primary/25 bg-primary/10 text-primary"
                  >
                    <Music className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold leading-snug text-foreground">
                      {t(
                        invalidSpotify === 'shortened'
                          ? 'reader.spotify.invalid.shortenedTitle'
                          : 'reader.spotify.invalid.malformedTitle',
                      )}
                    </h2>
                    <p id={spotifyHintId} className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {t(
                        invalidSpotify === 'shortened'
                          ? 'reader.spotify.invalid.shortenedDescription'
                          : 'reader.spotify.invalid.malformedDescription',
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2 self-end md:self-center">
                  <button
                    type="button"
                    onClick={() => handleTextChange(EXAMPLE_SONG_URL, 'discrete')}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-foreground shadow-2xs transition hover:border-primary hover:bg-secondary"
                  >
                    <Music aria-hidden="true" className="size-3.5 text-primary" />
                    <span>{t('reader.spotify.invalid.tryExample')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleTextChange('', 'discrete')
                      textarea.current?.focus()
                    }}
                    className="rounded-full px-3 py-1.5 text-xs font-medium text-muted-foreground transition hover:bg-primary/10 hover:text-foreground"
                  >
                    {t('reader.clear')}
                  </button>
                </div>
              </div>
            </div>
          )}

          {spotifyView &&
            input &&
            !invalidSpotify &&
            (spotifyView.status === 'done' || spotifyLink?.url === spotifyView.link.url) && (
            <SpotifySource
              state={spotifyView}
              activeText={input}
              onSelectText={selectDiscreteText}
              onDismiss={dismissSpotify}
              onRetry={() => {
                setSpotify(undefined)
                setSpotifyRetry((n) => n + 1)
              }}
              onRequestLyrics={() => spotifyView.status === 'done' && requestLyrics(spotifyView.link, input)}
            />
          )}

          {loadError && (
            <Card className="border-destructive/40 bg-destructive-soft p-4 text-sm text-destructive-soft-foreground">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span>{t(loadError)}</span>
                <button
                  type="button"
                  onClick={retryLoad}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-destructive bg-card px-3 text-xs font-medium text-foreground transition hover:bg-secondary"
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  {t("reader.spotify.retry")}
                </button>
              </div>
            </Card>
          )}

          {visibleAnalysisError && (
            <Card className="border-destructive/40 bg-destructive-soft p-4 text-sm text-destructive-soft-foreground">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span>{t(visibleAnalysisError)}</span>
                <button
                  type="button"
                  onClick={() => {
                    changeSource.current = 'discrete'
                    setAnalysisError(undefined)
                    setAnalysisRetry((n) => n + 1)
                  }}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-destructive bg-card px-3 text-xs font-medium text-foreground transition hover:bg-secondary"
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  {t("reader.spotify.retry")}
                </button>
              </div>
            </Card>
          )}

          {showAnalysisLoading && (
            <AnalysisLoadingCard label={loading ? t('reader.loadingDictionary') : t('reader.working')} />
          )}

          {result?.kind === 'analysis' && !lyrics && (
            <>
              <SentenceView
                text={result.text}
                segments={result.segments}
                options={options}
                onOptions={updateOptions}
                selected={selected}
                onSelect={selectWord}
              />
              {sentenceTranscriptions && (
                <Transcriptions
                  text={result.text}
                  translation={translation}
                  language={language}
                  onRetryTranslation={retryTranslation}
                  hiragana={sentenceTranscriptions.hiragana}
                  romaji={sentenceTranscriptions.romaji}
                />
              )}
            </>
          )}

          <StudyBridgeBar fromModule={fromModule} />
      </div>

      {(lyrics || words.length > 0 || result?.kind === 'english') && (
        <ActiveKanji value={wide ? panelKanji : undefined}>
          <div className={`mt-8 grid items-start gap-6 ${folded || noMatches ? '' : 'lg:grid-cols-[minmax(0,1fr)_340px]'}`}>
            <div className="min-w-0">
              {result?.kind === 'analysis' && lyrics && (
                <LyricsView
                  text={result.text}
                  lines={lines}
                  translation={translation}
                  options={options}
                  onOptions={updateOptions}
                  language={language}
                  selected={selected}
                  onSelect={toggleSelected}
                  onRetryTranslation={retryTranslation}
                  onShowKanji={wide && folded && panelKanji ? showKanjiPanel : undefined}
                  onKanji={openKanji}
                />
              )}

              {result?.kind === 'analysis' && !lyrics && words.length > 0 && (
                <section aria-labelledby="reader-words">
                  <div className="mb-3.5 flex flex-wrap items-baseline gap-x-3.5 gap-y-1 border-b border-border pb-2.5">
                    <h2 id="reader-words" className="font-hand text-2xl font-semibold">{t('reader.words')}</h2>
                    {lang !== 'ja' && <span lang="ja" aria-hidden="true" className="font-hand text-[17px] text-primary">単語</span>}
                    <KanjiHint wide={wide} />
                  </div>
                  <div className="grid gap-4 md:grid-cols-2">
                    {words.map((s) => (
                      <div key={`${s.index}-${s.surface}`} id={`word-${s.index}`} className="scroll-mt-20">
                        <SegmentCard segment={s} onKanji={setKanji} highlighted={selected === s.index} />
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {result?.kind === 'english' && (
                result.words.length ? (
                  <section className="grid gap-4 md:grid-cols-2">
                    {result.words.map((w) => <EntryCard key={w.id} word={w} onKanji={setKanji} />)}
                  </section>
                ) : (
                  <Card className="px-5 py-4">
                    <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                      <div className="flex items-start gap-3.5">
                        <span
                          aria-hidden="true"
                          className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full border border-border bg-secondary text-muted-foreground"
                        >
                          <BookOpen className="size-4" />
                        </span>
                        <div className="min-w-0">
                          <h2 className="text-sm font-semibold leading-snug text-foreground">
                            {t('reader.englishEmpty.title')}
                          </h2>
                          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                            {t('reader.englishEmpty.description')}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-2 self-end md:self-center">
                        <button
                          type="button"
                          onClick={() => selectDiscreteText(EXAMPLE_ENGLISH_QUERY)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-foreground shadow-2xs transition hover:border-primary hover:bg-secondary"
                        >
                          <span>{t('reader.englishEmpty.tryExample')}</span>
                        </button>
                        <a
                          href={`https://www.deepl.com/translator#${lang === 'es' ? 'es' : 'en'}/ja/${encodeURIComponent(result.query)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary/60 px-3.5 py-1.5 text-xs font-medium text-foreground transition hover:bg-secondary"
                        >
                          <span>{t('reader.translation.openIn', { provider: 'DeepL' })}</span>
                          <ExternalLink aria-hidden="true" className="size-3 text-muted-foreground" />
                        </a>
                      </div>
                    </div>
                  </Card>
                )
              )}
            </div>

            {wide && panelKanji && !folded && !noMatches && (
              <aside aria-label={t('reader.kanji')} className="ink-card sticky top-6 max-h-[calc(100dvh-3rem)] overflow-y-auto p-5">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <div className="flex items-baseline gap-2">
                    <h2 className="font-hand text-lg font-semibold">{t('reader.kanji')}</h2>
                    {lang !== 'ja' && <span lang="ja" aria-hidden="true" className="font-hand text-[15px] text-primary">漢字</span>}
                  </div>
                  {lyrics && (
                    <IconButton label={t('reader.hideKanjiPanel')} onClick={hideKanjiPanel}>
                      <PanelRightClose className="size-4" />
                    </IconButton>
                  )}
                </div>
                {/* Keyed so a newly picked kanji fades in, which ties the click in a word card to this panel. */}
                <div key={panelKanji} className="animate-in fade-in slide-in-from-right-2 duration-300">
                  <KanjiDetails char={panelKanji} dictVersion={dictVersion} onKanji={setKanji} />
                </div>
              </aside>
            )}
          </div>
        </ActiveKanji>
      )}

      <p className="mt-10 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {/* Attribution required by the EDRDG and KanjiVG licences. Dictionary versions are in reader/data/meta.json. */}
        <a
          className="inline-flex min-h-6 items-center py-1 underline underline-offset-4 hover:text-foreground"
          href="https://www.edrdg.org/edrdg/licence.html"
          title={meta ? t('reader.attribution.dictionaryTitle', { count: wordCount().toLocaleString(), words: meta.words, kanji: meta.kanji }) : undefined}
        >
          JMdict &amp; KANJIDIC2 © EDRDG, CC BY-SA 4.0
        </a>
        <a className="inline-flex min-h-6 items-center py-1 underline underline-offset-4 hover:text-foreground" href="https://kanjivg.tagaini.net/">KanjiVG, CC BY-SA 3.0</a>
        <a className="inline-flex min-h-6 items-center py-1 underline underline-offset-4 hover:text-foreground" href="http://www.tanos.co.uk/jlpt/">{t('reader.attribution.jlptLists')}</a>
        <span>{t('reader.attribution.translationsBy', { provider: 'DeepL' })}</span>
      </p>

      {Boolean(shownKanji && !wide) && (
        <KanjiSheet open char={shownKanji} dictVersion={dictVersion} onClose={closeKanji} onKanji={setKanji} />
      )}
    </div>
  )

}

const LOADING_SKELETON_GROUPS: ReadonlyArray<{
  furigana?: { width: string; align?: 'start' }
  surface: { width: string; roundedFull?: boolean; muted?: boolean }
  romaji?: { width: string; align?: 'start' }
}> = [
  { furigana: { width: '3.5rem' }, surface: { width: '5rem' }, romaji: { width: '3.5rem' } },
  { surface: { width: '1.5rem' }, romaji: { width: '1rem' } },
  { furigana: { width: '4rem', align: 'start' }, surface: { width: '11rem' }, romaji: { width: '7rem', align: 'start' } },
  { surface: { width: '0.75rem', roundedFull: true, muted: true } },
]

function AnalysisLoadingCard({ label }: { label: string }) {
  return (
    <Card aria-busy="true" className="p-5 sm:p-6">
      <div className="mb-6 flex items-center gap-2.5 text-sm font-medium text-muted-foreground">
        <LoaderCircle aria-hidden="true" className="size-4 shrink-0 motion-safe:animate-spin text-muted-foreground" />
        <span>{label}</span>
      </div>
      <div aria-hidden="true" className="flex flex-wrap items-end gap-x-5 gap-y-6 pb-1">
        {LOADING_SKELETON_GROUPS.map((group, index) => (
          <div key={index} className="flex flex-col items-center gap-2">
            {group.furigana ? (
              <Skeleton
                widths={[group.furigana.width]}
                className={group.furigana.align === 'start' ? 'self-start pl-1' : undefined}
                barClassName="h-2.5 rounded-full opacity-80"
              />
            ) : (
              <div className="h-2.5" />
            )}
            <Skeleton
              widths={[group.surface.width]}
              barClassName={`h-6 ${group.surface.roundedFull ? 'rounded-full' : 'rounded-md'} ${group.surface.muted ? 'opacity-80' : ''}`}
            />
            {group.romaji ? (
              <Skeleton
                widths={[group.romaji.width]}
                className={group.romaji.align === 'start' ? 'self-start pl-2' : undefined}
                barClassName="h-2.5 rounded-full opacity-75"
              />
            ) : (
              <div className="h-2.5" />
            )}
          </div>
        ))}
      </div>
    </Card>
  )
}

export function SpotifySource({
  state,
  activeText,
  onSelectText,
  onRetry,
  onRequestLyrics,
  onDismiss,
}: {
  state: SpotifyState
  activeText?: string
  onSelectText?: (value: string) => void
  onRetry?: () => void
  onRequestLyrics?: () => void
  onDismiss?: () => void
}) {
  const { t } = useReaderI18n()
  const announce = useAnnounce()
  const lastStateKeyRef = useRef<string | null>(null)
  const lastLyricsKeyRef = useRef<string | null>(null)
  const lyrics = state.status === 'done' && state.link.kind === 'track' ? (state.lyrics ?? { status: 'idle' as const }) : undefined
  const stateStatus = state.status
  const stateErrorCode = state.status === 'error' ? state.code : undefined
  const lyricsStatus = lyrics?.status
  const lyricsErrorCode = lyrics?.status === 'error' ? lyrics.code : undefined

  useEffect(() => {
    if (stateStatus === 'loading') {
      if (lastStateKeyRef.current !== 'loading') {
        lastStateKeyRef.current = 'loading'
        announce(t('reader.spotify.loadingTrack'), 'polite')
      }
      return
    }
    if (stateStatus === 'error' && stateErrorCode) {
      const key = `error:${stateErrorCode}`
      if (lastStateKeyRef.current !== key) {
        lastStateKeyRef.current = key
        announce(`Spotify: ${t(SPOTIFY_ERROR_KEYS[stateErrorCode])}`, 'assertive')
      }
      return
    }
    lastStateKeyRef.current = null
  }, [announce, stateErrorCode, stateStatus, t])

  useEffect(() => {
    if (lyricsStatus === 'loading') {
      if (lastLyricsKeyRef.current !== 'loading') {
        lastLyricsKeyRef.current = 'loading'
        announce(t('reader.spotify.loadingLyrics'), 'polite')
      }
      return
    }
    if (lyricsStatus === 'missing') {
      if (lastLyricsKeyRef.current !== 'missing') {
        lastLyricsKeyRef.current = 'missing'
        announce(t('reader.spotify.noLyrics'), 'polite')
      }
      return
    }
    if (lyricsStatus === 'error' && lyricsErrorCode) {
      const key = `error:${lyricsErrorCode}`
      if (lastLyricsKeyRef.current !== key) {
        lastLyricsKeyRef.current = key
        announce(t(SPOTIFY_ERROR_KEYS[lyricsErrorCode]), 'assertive')
      }
      return
    }
    lastLyricsKeyRef.current = null
  }, [announce, lyricsErrorCode, lyricsStatus, t])

  if (state.status === 'loading') {
    return (
      <div className="ink-card flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span
            aria-hidden="true"
            className="flex size-10 shrink-0 animate-pulse items-center justify-center rounded-lg border border-[#1db954]/20 bg-[#1db954]/10 text-[#1db954]"
          >
            <Music className="size-4" />
          </span>
          <div className="flex min-w-0 items-center gap-2 text-muted-foreground">
            <LoaderCircle aria-hidden="true" className="size-4 shrink-0 animate-spin" />
            <span className="truncate">{t('reader.spotify.loadingTrack')}</span>
          </div>
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label={t('reader.spotify.dismiss')}
            title={t('reader.spotify.dismiss')}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-secondary hover:text-foreground"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>
    )
  }

  const label = state.status === 'error'
    ? `Spotify: ${t(SPOTIFY_ERROR_KEYS[state.code])}`
    : state.artist
      ? `${state.title} · ${state.artist}`
      : state.title
  const showTitleHint =
    state.status === 'done' &&
    Boolean(lyrics && (lyrics.status === 'idle' || lyrics.status === 'loading')) &&
    (activeText === undefined || activeText === state.title.trim())

  return (
    <div
      className="ink-card flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {state.status === 'done' && state.thumbnail ? (
          // The thumbnail is Spotify's CDN image at its own size; next/image would need a remote pattern for it.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={state.thumbnail}
            alt=""
            onError={(e) => (e.currentTarget.style.visibility = 'hidden')}
            className="size-10 shrink-0 rounded-lg object-cover"
          />
        ) : (
          <span
            aria-hidden="true"
            className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-[#1db954]/20 bg-[#1db954]/10 text-[#1db954]"
          >
            <Music className="size-4" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className={`truncate ${state.status === 'error' ? 'text-destructive' : 'font-hand font-medium text-foreground'}`}>
            {label}
          </p>
          {showTitleHint && (
            <p className="truncate text-xs text-muted-foreground">
              {t('reader.spotify.analyzingTitle')}
            </p>
          )}
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        {state.status === 'error' && onRetry && (
          <button
            type="button"
            onClick={onRetry}
            aria-label={t("reader.retryLink")}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-muted-foreground transition hover:bg-secondary hover:text-foreground"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            {t("reader.spotify.retry")}
          </button>
        )}
        {lyrics?.status === 'missing' && (
          <span className="text-muted-foreground">
            {t("reader.spotify.noLyrics")}
          </span>
        )}
        {lyrics?.status === 'error' && (
          <span className="min-w-0 truncate text-destructive">
            {t(SPOTIFY_ERROR_KEYS[lyrics.code])}
          </span>
        )}
        {lyrics && lyrics.status !== 'done' && lyrics.status !== 'missing' && onRequestLyrics && (
          <button
            type="button"
            onClick={onRequestLyrics}
            disabled={lyrics.status === 'loading'}
            aria-label={lyrics.status === 'loading' ? undefined : lyrics.status === 'error' ? t('reader.spotify.retryLyricsAria') : t('reader.spotify.loadLyricsAria')}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-primary bg-primary-soft px-3.5 text-xs font-semibold text-primary-soft-foreground shadow-2xs transition hover:border-primary hover:bg-primary/15 disabled:opacity-60"
          >
            {lyrics.status === 'loading' ? (
              <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" />
            ) : lyrics.status === 'error' ? (
              <RotateCcw aria-hidden="true" className="size-3.5" />
            ) : (
              <Music aria-hidden="true" className="size-3.5" />
            )}
            <span>
              {lyrics.status === 'loading'
                ? t('reader.spotify.loadingLyrics')
                : lyrics.status === 'error'
                  ? t('reader.spotify.retry')
                  : t('reader.spotify.loadLyrics')}
            </span>
          </button>
        )}
        {state.status === 'done' && lyrics?.status === 'done' && onSelectText && (
          <div className="flex items-center gap-1" role="group" aria-label={t('reader.spotify.songContent')}>
            <ToggleChip
              label={t('reader.spotify.showLyrics')}
              pressed={activeText === lyrics.text.trim()}
              onChange={() => onSelectText(lyrics.text)}
            >
              {t('reader.spotify.lyrics')}
            </ToggleChip>
            <ToggleChip
              label={t('reader.spotify.showTitle')}
              pressed={activeText === state.title.trim()}
              onChange={() => onSelectText(state.title)}
            >
              {t('reader.spotify.title')}
            </ToggleChip>
          </div>
        )}
        <a
          href={state.link.url}
          target="_blank"
          rel="noreferrer"
          aria-label={t('reader.spotify.openInSpotify')}
          title={t('reader.spotify.openInSpotify')}
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-secondary hover:text-foreground"
        >
          <ExternalLink className="size-4" aria-hidden="true" />
        </a>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label={t('reader.spotify.dismiss')}
            title={t('reader.spotify.dismiss')}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-secondary hover:text-foreground"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  )
}
