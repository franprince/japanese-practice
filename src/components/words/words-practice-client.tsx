"use client"

import dynamic from "next/dynamic"
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { GameCard } from "./game-card"
import { getWordsSubtitleKey } from "./words-subtitle"
import { Card, CardContent } from "@/components/ui/card"
import { StatsDisplay } from "@/components/game/stats-display"
import { SessionSummaryCard } from "@/components/game/session-summary-card"
import { ReviewDeckBanner } from "@/components/game/review-deck-banner"
import { GamePageLayout } from "@/components/layouts/game-page-layout"
import { PracticeSettingsTrigger } from "@/components/game/practice-settings-trigger"
import { SessionProgress } from "@/components/game/session-progress"
import { useAnnounce } from "@/components/ui/live-region"
import { resolvePracticeFilter, type WordQuestion, type WordFilter, type CharacterGroup } from "@/lib/japanese/words"
import { getCharacterGroups, preloadKanaDictionary } from "@/lib/japanese/shared"
import { beginnerSettings } from "@/lib/practice-preferences"
import { wordReviewKey } from "@/lib/review-deck"
import { usePracticePreferences } from "@/hooks/use-practice-preferences"
import { useReviewDeck } from "@/hooks/use-review-deck"
import { useSessionProgress } from "@/hooks/use-session-progress"
import { useMobileWordset } from "@/hooks/use-mobile-wordset"
import type { InitialWordQuestion } from "@/hooks/use-word-game"
import { useI18n } from "@/lib/i18n"
import type { GameMode, WordsGameType } from "@/types/game"

const WordsSettingsOverlay = dynamic(
  () => import("./words-settings-overlay").then((m) => m.WordsSettingsOverlay),
  { ssr: false },
)
const preloadWordsSettingsOverlay = () => { import("./words-settings-overlay").catch(() => {}) }
const MobileWordsetModal = dynamic(
  () => import("./mobile-wordset-modal").then((m) => m.MobileWordsetModal),
  { ssr: false },
)
const ReviewDeckManagerDialog = dynamic(
  () => import("@/components/game/review-deck-manager-dialog").then((m) => m.ReviewDeckManagerDialog),
  { ssr: false },
)
const preloadReviewDeckManagerDialog = () => { import("@/components/game/review-deck-manager-dialog").catch(() => {}) }

function WordsSearchParamsSync({
  onBeginnerPreset,
  onAutoReview,
}: {
  onBeginnerPreset: () => void
  onAutoReview: () => void
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const appliedBeginnerRef = useRef(false)
  const autoReviewedRef = useRef(false)
  const isBeginner = searchParams.get("preset") === "beginner"
  const isReview = searchParams.get("review") === "1"

  useEffect(() => {
    if (!isBeginner || appliedBeginnerRef.current) return
    appliedBeginnerRef.current = true
    onBeginnerPreset()
    if (searchParams.has("preset")) router.replace("/words", { scroll: false })
  }, [isBeginner, onBeginnerPreset, searchParams, router])

  useEffect(() => {
    if (autoReviewedRef.current || !isReview) return
    autoReviewedRef.current = true
    onAutoReview()
    router.replace("/words", { scroll: false })
  }, [isReview, onAutoReview, router])

  return null
}

export interface WordsPracticeClientProps {
  initialCharacterGroups?: CharacterGroup[]
  initialQuestion?: InitialWordQuestion
}

export function WordsPracticeClient({ initialCharacterGroups, initialQuestion }: WordsPracticeClientProps) {
  const { t, lang } = useI18n()
  const announce = useAnnounce()
  const [settings, saveSettings, applyEphemeral] = usePracticePreferences("words")
  const {
    gameType, mobileConfirmOpen, downloadProgress, busy, downloadError,
    persisting, wordsetSizeLabel, setGameType, confirmWordMode, cancelConfirm,
  } = useMobileWordset(lang, undefined, settings.gameType)
  const wordsDeck = useReviewDeck("words")
  const { save: saveWord, removeMissed: removeMissedWord, questions: deckQuestions } = wordsDeck
  const initialWord = initialQuestion?.question.word
  const onPersistMissed = useCallback((question: WordQuestion) => {
    if (gameType === "words" && question.word !== initialWord) saveWord(question, "missed")
  }, [gameType, saveWord, initialWord])
  const session = useSessionProgress<WordQuestion>({
    t,
    basePoints: 1,
    defaultTargetCount: settings.targetCount,
    defaultPlayMode: settings.playMode,
    questionKey: wordReviewKey,
    onPersistMissed,
    onPersistMastered: removeMissedWord,
  })
  const { startReviewWith, resetSession, updatePacing } = session

  const [characterGroups, setCharacterGroups] = useState<CharacterGroup[]>(() => initialCharacterGroups ?? [])
  const [groupsReady, setGroupsReady] = useState(() => Boolean(initialCharacterGroups?.length))
  const [groupError, setGroupError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const lastGroupStatusRef = useRef<"error" | "loading" | "ready" | null>(null)
  const groupStatus: "error" | "loading" | "ready" = groupError ? "error" : !groupsReady ? "loading" : "ready"

  useEffect(() => {
    if (lastGroupStatusRef.current === groupStatus) return
    lastGroupStatusRef.current = groupStatus
    if (groupStatus === "error") announce(t("practice.loadingError"), "assertive")
    else if (groupStatus === "loading") announce(t("loading"), "polite")
  }, [announce, groupStatus, t])
  const [incorrectChars, setIncorrectChars] = useState<Map<string, { count: number; romaji: string }>>(new Map())
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [focusCardOnMount, setFocusCardOnMount] = useState(false)
  const [managerOpen, setManagerOpen] = useState(false)

  const startDeckReview = useCallback(() => {
    if (!deckQuestions.length) return
    setIncorrectChars(new Map())
    startReviewWith(deckQuestions)
    announce(t(deckQuestions.length === 1 ? "reviewDeck.reviewStartedOne" : "reviewDeck.reviewStarted", { count: deckQuestions.length }))
  }, [deckQuestions, startReviewWith, announce, t])

  const filter = useMemo<WordFilter>(
    () => settings.filter ?? { selectedGroups: characterGroups.map(group => group.id), minLength: 3, maxLength: 6 },
    [settings.filter, characterGroups],
  )
  const practiceFilter = useMemo(
    () => resolvePracticeFilter(settings.mode, filter, characterGroups),
    [settings.mode, filter, characterGroups],
  )

  useEffect(() => {
    preloadKanaDictionary()
    if (initialCharacterGroups?.length && attempt === 0) return
    let active = true
    getCharacterGroups()
      .then(groups => { if (active) { setCharacterGroups(groups); setGroupsReady(true) } })
      .catch(() => { if (active) setGroupError(true) })
    return () => { active = false }
  }, [attempt, initialCharacterGroups])

  const currentPlayMode = session.reviewing ? settings.playMode : session.playMode

  const reset = useCallback((mode?: "infinite" | "session", count?: number) => {
    resetSession(mode, count)
    setIncorrectChars(new Map())
  }, [resetSession])

  const exitReview = useCallback(() => {
    reset(settings.playMode, settings.targetCount)
  }, [reset, settings.playMode, settings.targetCount])

  const openManager = useCallback(() => setManagerOpen(true), [])
  const openSettings = useCallback(() => setSettingsOpen(true), [])

  const applyBeginnerPreset = useCallback(() => {
    applyEphemeral(beginnerSettings)
    reset(beginnerSettings.playMode, beginnerSettings.targetCount)
  }, [applyEphemeral, reset])

  const apply = (mode: GameMode, nextType: WordsGameType, playMode: "session" | "infinite", targetCount: number, nextFilter: WordFilter) => {
    const subjectChanged = mode !== settings.mode || nextType !== gameType || JSON.stringify(nextFilter) !== JSON.stringify(filter)
    const pacingChanged = playMode !== currentPlayMode || targetCount !== session.settingsTargetCount
    if (!subjectChanged && !pacingChanged) return
    setFocusCardOnMount(false)
    saveSettings({ version: 1, mode, gameType: nextType, playMode, targetCount, filter: nextFilter })
    if (nextType !== gameType) setGameType(nextType)
    if (subjectChanged) reset(playMode, targetCount)
    else updatePacing(playMode, targetCount)
  }

  const modeLabel = t(settings.mode === "custom" ? "custom" : settings.mode === "hiragana" ? "hiraganaLabel" : settings.mode === "katakana" ? "katakanaLabel" : "bothLabel")
  const typeLabel = t(gameType === "words" ? "modeWords" : gameType === "characters" ? "modeCharacters" : "modeGuess")
  const subtitle = t(getWordsSubtitleKey(settings.mode, gameType))

  return <GamePageLayout kicker="ローマ字の練習" title={t("wordsLabel")} subtitle={subtitle}
    configuration={`${modeLabel} · ${typeLabel}`} progress={<SessionProgress {...session} />}
    settingsTrigger={<PracticeSettingsTrigger onClick={openSettings} onPreload={preloadWordsSettingsOverlay} />}
    topbarContent={
      <ReviewDeckBanner
        count={wordsDeck.count}
        reviewing={session.reviewing}
        inProgress={session.answeredCount > 0 && !session.sessionComplete}
        onStartReview={startDeckReview}
        onExitReview={exitReview}
        onManage={openManager}
        onPreload={preloadReviewDeckManagerDialog}
      />
    }
    stats={<StatsDisplay {...session} />}
  >
    <Suspense fallback={null}>
      <WordsSearchParamsSync onBeginnerPreset={applyBeginnerPreset} onAutoReview={startDeckReview} />
    </Suspense>
    {settingsOpen && (
      <WordsSettingsOverlay open={settingsOpen} onOpenChange={setSettingsOpen} mode={settings.mode} gameType={gameType} playMode={currentPlayMode} targetCount={session.settingsTargetCount} filter={filter} onApply={apply} characterGroups={characterGroups} hasActiveSession={session.answeredCount > 0 && !session.sessionComplete} reviewing={session.reviewing} />
    )}
    {managerOpen && (
      <ReviewDeckManagerDialog
        open={managerOpen}
        onOpenChange={setManagerOpen}
        kind="words"
        onStartReview={startDeckReview}
      />
    )}
    {session.sessionComplete
      ? <SessionSummaryCard
          {...session.sessionSummaryProps}
          onReview={session.sessionSummaryProps.onReview ? () => { setFocusCardOnMount(true); setIncorrectChars(new Map()); session.sessionSummaryProps.onReview?.() } : undefined}
          onRestart={() => { setFocusCardOnMount(true); reset(settings.playMode, settings.targetCount) }}
          onSwitchToInfinite={() => { setFocusCardOnMount(true); saveSettings({ ...settings, playMode: "infinite" }); reset("infinite") }}
          incorrectChars={incorrectChars}
          incorrectCharsLabel={t("incorrectChars")}
          tableCharacterLabel={t("tableCharacter")}
          tableErrorsLabel={t("tableErrors")}
        />
      : groupError ? <div className="space-y-3 rounded-xl border p-5"><p>{t("practice.loadingError")}</p><button className="min-h-11 underline" onClick={() => { setGroupError(false); setAttempt(value => value + 1) }}>{t("practice.retry")}</button></div>
      : !groupsReady ? (
        <div className="w-full max-w-none mx-auto" aria-busy="true">
          <Card className="border-border/50 bg-card/80 backdrop-blur-sm">
            <CardContent className="py-12 text-center">
              <p className="text-muted-foreground motion-safe:animate-pulse">{t("loading")}</p>
            </CardContent>
          </Card>
        </div>
      )
      : <GameCard sessionId={session.sessionId} mode={settings.mode} filter={practiceFilter} onSessionEvent={session.handleSessionEvent} onRequestOpenSettings={openSettings} disableNext={session.sessionComplete} focusOnMount={focusCardOnMount} suppressFocus={settingsOpen || mobileConfirmOpen || managerOpen} gameType={gameType} initialQuestion={initialQuestion} initialIncorrectChars={incorrectChars} onIncorrectCharsChange={setIncorrectChars} reviewQuestions={session.reviewQuestions} onQuestionMissed={session.onQuestionMissed} onQuestionCorrect={session.onQuestionCorrect} />}
    {mobileConfirmOpen && (
      <MobileWordsetModal open={mobileConfirmOpen} title={t("words.downloadTitle")} message={t("words.downloadMessage", { size: wordsetSizeLabel })} progress={downloadProgress} busy={busy} error={downloadError ? t(downloadError) : null} statusMessage={t(persisting ? "words.downloadPersisting" : "words.downloading")} onCancel={() => { cancelConfirm(); saveSettings({ ...settings, gameType: "characters" }) }} onConfirm={confirmWordMode} confirmLabel={t(downloadError ? "words.downloadRetry" : "common.download")} cancelLabel={t("common.cancel")} confirmDisabled={busy} />
    )}
  </GamePageLayout>
}
