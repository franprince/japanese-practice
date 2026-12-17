"use client"
import dynamic from "next/dynamic"
import { Suspense, useState, useEffect, useMemo, useCallback, useRef } from "react"
import { GameCard } from "@/components/words/game-card"
import { getWordsSubtitleKey } from "@/components/words/words-subtitle"
import { Card, CardContent } from "@/components/ui/card"
import { StatsDisplay } from "@/components/game/stats-display"
import { resolvePracticeFilter, type WordQuestion, type WordFilter, type CharacterGroup } from "@/lib/japanese/words"
import { getCharacterGroups, preloadKanaDictionary } from "@/lib/japanese/shared"
import type { GameMode, WordsGameType } from "@/types/game"
import { SessionSummaryCard } from "@/components/game/session-summary-card"
import { ReviewDeckBanner } from "@/components/game/review-deck-banner"
import { GamePageLayout } from "@/components/layouts/game-page-layout"
import { PracticeSettingsTrigger } from "@/components/game/practice-settings-trigger"
import { SessionProgress } from "@/components/game/session-progress"
import { practiceHeaderPlaceholders } from "@/components/game/practice-ready"
import { useRouter, useSearchParams } from "next/navigation"
import { beginnerSettings } from "@/lib/practice-preferences"
import { useHydrated } from "@/hooks/use-hydrated"
import { usePracticePreferences } from "@/hooks/use-practice-preferences"
import { useReviewDeck } from "@/hooks/use-review-deck"
import { useSessionProgress } from "@/hooks/use-session-progress"
import { useI18n } from "@/lib/i18n"
import { useMobileWordset } from "@/hooks/use-mobile-wordset"
import { wordReviewKey } from "@/lib/review-deck"
import { useAnnounce } from "@/components/ui/live-region"

const WordsSettingsOverlay = dynamic(
  () => import("@/components/words/words-settings-overlay").then((m) => m.WordsSettingsOverlay),
  { ssr: false },
)
const preloadWordsSettingsOverlay = () => { import("@/components/words/words-settings-overlay").catch(() => {}) }
const MobileWordsetModal = dynamic(
  () => import("@/components/words/mobile-wordset-modal").then((m) => m.MobileWordsetModal),
  { ssr: false },
)

function WordsShellFallback() {
  const { t } = useI18n()
  return (
    <GamePageLayout
      kicker="ローマ字の練習"
      title={t("wordsLabel")}
      subtitle={t("tip")}
      {...practiceHeaderPlaceholders}
    >
      {null}
    </GamePageLayout>
  )
}

export default function WordsPage() {
  const ready = useHydrated()
  if (!ready) return <WordsShellFallback />
  return <Suspense fallback={<WordsShellFallback />}><WordsPractice /></Suspense>
}
function WordsPractice() {
  const { t, lang } = useI18n()
  const router = useRouter()
  const searchParams = useSearchParams()
  const [beginner] = useState(() => searchParams.get("preset") === "beginner")
  const [settings, saveSettings] = usePracticePreferences("words", beginner ? beginnerSettings : undefined)
  const announce = useAnnounce()
  const {
    gameType, isMobile, mobileConfirmOpen, downloadProgress, busy, downloadError,
    persisting, wordsetSizeMB, setGameType, confirmWordMode, cancelConfirm,
  } = useMobileWordset(lang, undefined, settings.gameType)
  const wordsDeck = useReviewDeck("words")
  const { save: saveWord, removeMissed: removeMissedWord, questions: deckQuestions } = wordsDeck
  const onPersistMissed = useCallback((question: WordQuestion) => {
    if (gameType === "words") saveWord(question, "missed")
  }, [gameType, saveWord])
  const session = useSessionProgress<WordQuestion>({
    t,
    basePoints: 1,
    defaultTargetCount: settings.targetCount,
    defaultPlayMode: settings.playMode,
    questionKey: wordReviewKey,
    onPersistMissed,
    onPersistMastered: removeMissedWord,
  })
  const { startReviewWith } = session
  const [incorrectChars, setIncorrectChars] = useState<Map<string, { count: number; romaji: string }>>(new Map())
  const startDeckReview = useCallback(() => {
    if (!deckQuestions.length) return
    setIncorrectChars(new Map())
    startReviewWith(deckQuestions)
    announce(t("reviewDeck.reviewStarted", { count: deckQuestions.length }))
  }, [deckQuestions, startReviewWith, announce, t])
  const autoReviewedRef = useRef(false)
  useEffect(() => {
    if (beginner && searchParams.has("preset")) router.replace("/words", { scroll: false })
  }, [beginner, searchParams, router])
  useEffect(() => {
    if (autoReviewedRef.current || searchParams.get("review") !== "1") return
    autoReviewedRef.current = true
    startDeckReview()
    router.replace("/words", { scroll: false })
  }, [searchParams, startDeckReview, router])
  const [characterGroups, setCharacterGroups] = useState<CharacterGroup[]>([])
  const [groupsReady, setGroupsReady] = useState(false)
  const [groupError, setGroupError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const filter = useMemo<WordFilter>(
    () => settings.filter ?? { selectedGroups: characterGroups.map(group => group.id), minLength: 3, maxLength: 6 },
    [settings.filter, characterGroups],
  )
  const practiceFilter = useMemo(
    () => resolvePracticeFilter(settings.mode, filter, characterGroups),
    [settings.mode, filter, characterGroups],
  )
  useEffect(() => {
    let active = true
    preloadKanaDictionary()
    getCharacterGroups().then(groups => { if (active) { setCharacterGroups(groups); setGroupsReady(true) } }).catch(() => { if (active) setGroupError(true) })
    return () => { active = false }
  }, [attempt])
  const currentPlayMode = session.reviewing ? settings.playMode : session.playMode
  const reset = (mode?: "infinite" | "session", count?: number) => { session.resetSession(mode, count); setIncorrectChars(new Map()) }
  const apply = (mode: GameMode, nextType: WordsGameType, playMode: "session" | "infinite", targetCount: number, nextFilter: WordFilter) => {
    const subjectChanged = mode !== settings.mode || nextType !== gameType || JSON.stringify(nextFilter) !== JSON.stringify(filter)
    const pacingChanged = playMode !== currentPlayMode || targetCount !== session.settingsTargetCount
    if (!subjectChanged && !pacingChanged) return
    saveSettings({ version: 1, mode, gameType: nextType, playMode, targetCount, filter: nextFilter })
    if (nextType !== gameType) setGameType(nextType)
    if (subjectChanged) reset(playMode, targetCount)
    else session.updatePacing(playMode, targetCount)
  }
  const modeLabel = t(settings.mode === "custom" ? "custom" : settings.mode === "hiragana" ? "hiraganaLabel" : settings.mode === "katakana" ? "katakanaLabel" : "bothLabel")
  const typeLabel = t(gameType === "words" ? "modeWords" : gameType === "characters" ? "modeCharacters" : "modeGuess")
  const subtitle = t(getWordsSubtitleKey(settings.mode, gameType))
  return <GamePageLayout kicker="ローマ字の練習" title={t("wordsLabel")} subtitle={subtitle}
    configuration={`${modeLabel} · ${typeLabel}`} progress={<SessionProgress {...session} />}
    settingsTrigger={<PracticeSettingsTrigger onClick={() => setSettingsOpen(true)} onPreload={preloadWordsSettingsOverlay} />}
    topbarContent={
      <ReviewDeckBanner
        count={wordsDeck.count}
        reviewing={session.reviewing}
        inProgress={session.answeredCount > 0 && !session.sessionComplete}
        onStartReview={startDeckReview}
        onExitReview={() => reset(settings.playMode, settings.targetCount)}
      />
    }
    stats={<StatsDisplay {...session} />}
    footer={isMobile && gameType === "characters" ? <p className="text-sm leading-relaxed text-muted-foreground">{t("practice.mobileWords")}</p> : undefined}
  >
    {settingsOpen && (
      <WordsSettingsOverlay open={settingsOpen} onOpenChange={setSettingsOpen} mode={settings.mode} gameType={gameType} playMode={currentPlayMode} targetCount={session.settingsTargetCount} filter={filter} onApply={apply} characterGroups={characterGroups} hasActiveSession={session.answeredCount > 0 && !session.sessionComplete} reviewing={session.reviewing} />
    )}
    {session.sessionComplete && <SessionSummaryCard {...session.sessionSummaryProps} onRestart={() => reset(settings.playMode, settings.targetCount)} onSwitchToInfinite={() => { saveSettings({ ...settings, playMode: "infinite" }); reset("infinite") }} incorrectChars={incorrectChars} incorrectCharsLabel={t("incorrectChars")} tableCharacterLabel={t("tableCharacter")} tableErrorsLabel={t("tableErrors")} />}
    {groupError ? <div role="alert" className="space-y-3 rounded-xl border p-5"><p>{t("practice.loadingError")}</p><button className="min-h-11 underline" onClick={() => { setGroupError(false); setAttempt(value => value + 1) }}>{t("practice.retry")}</button></div>
      : !groupsReady ? (
        <div className="w-full max-w-none mx-auto" role="status" aria-busy="true">
          <Card className="border-border/50 bg-card/80 backdrop-blur-sm">
            <CardContent className="py-12 text-center">
              <p className="text-muted-foreground motion-safe:animate-pulse">{t("loading")}</p>
            </CardContent>
          </Card>
        </div>
      )
      : <GameCard sessionId={session.sessionId} mode={settings.mode} filter={practiceFilter} onSessionEvent={session.handleSessionEvent} onRequestOpenSettings={() => setSettingsOpen(true)} disableNext={session.sessionComplete} suppressFocus={settingsOpen || mobileConfirmOpen} gameType={gameType} onIncorrectCharsChange={setIncorrectChars} reviewQuestions={session.reviewQuestions} onQuestionMissed={session.onQuestionMissed} onQuestionCorrect={session.onQuestionCorrect} />}
    {mobileConfirmOpen && (
      <MobileWordsetModal open={mobileConfirmOpen} title={t("words.downloadTitle")} message={`${t("words.downloadMessage")} (~${wordsetSizeMB}MB).`} progress={downloadProgress} busy={busy} error={downloadError ? t(downloadError) : null} statusMessage={t(persisting ? "words.downloadPersisting" : "words.downloading")} onCancel={() => { cancelConfirm(); saveSettings({ ...settings, gameType: "characters" }) }} onConfirm={confirmWordMode} confirmLabel={t(downloadError ? "words.downloadRetry" : "common.download")} cancelLabel={t("common.cancel")} confirmDisabled={busy} />
    )}
  </GamePageLayout>
}
