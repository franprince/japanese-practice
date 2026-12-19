"use client"

import dynamic from "next/dynamic"
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { GamePageLayout } from "@/components/layouts/game-page-layout"
import { PracticeSettings } from "@/components/game/practice-settings"
import { ReviewDeckBanner } from "@/components/game/review-deck-banner"
import { SessionProgress } from "@/components/game/session-progress"
import { SessionSummaryCard } from "@/components/game/session-summary-card"
import { StatsDisplay } from "@/components/game/stats-display"
import { useAnnounce } from "@/components/ui/live-region"
import { useHydrated } from "@/hooks/use-hydrated"
import { usePracticePreferences } from "@/hooks/use-practice-preferences"
import { useReviewDeck, type ReviewDeckKindFor } from "@/hooks/use-review-deck"
import { useSessionProgress } from "@/hooks/use-session-progress"
import type { PracticeReviewProps } from "@/hooks/use-mistake-review"
import type { GameSessionProps } from "@/lib/core/game-session"
import { useI18n, type TranslationKey } from "@/lib/i18n"
import { hasSubjectSettingsChanged, type PracticeKind, type PracticeSettingsByKind } from "@/lib/practice-preferences"

const ReviewDeckManagerDialog = dynamic(
  () => import("./review-deck-manager-dialog").then((m) => m.ReviewDeckManagerDialog),
  { ssr: false },
)
const preloadReviewDeckManagerDialog = () => { import("./review-deck-manager-dialog").catch(() => {}) }

type PracticeCardSessionProps<Question> = GameSessionProps & PracticeReviewProps<Question> & { disableNext: boolean; focusOnMount?: boolean }

export interface PracticePageShellProps<Kind extends PracticeKind, Question> {
  kind: Kind
  kicker: string
  titleKey: TranslationKey
  subtitleKey: TranslationKey
  /** Persists misses to this saved review deck and offers to practice it. */
  reviewDeck?: ReviewDeckKindFor<Question>
  formatConfiguration: (settings: PracticeSettingsByKind[Kind], t: (key: TranslationKey) => string) => ReactNode
  renderSubjectSettings: (draft: PracticeSettingsByKind[Kind], update: (next: Partial<PracticeSettingsByKind[Kind]>) => void, t: (key: TranslationKey) => string) => ReactNode
  renderGameCard: (sessionProps: PracticeCardSessionProps<Question>, settings: PracticeSettingsByKind[Kind]) => ReactNode
}

export function PracticePageShell<Kind extends PracticeKind, Question>({ kind, kicker, titleKey, subtitleKey, reviewDeck, formatConfiguration, renderSubjectSettings, renderGameCard }: PracticePageShellProps<Kind, Question>) {
  const { t } = useI18n()
  const announce = useAnnounce()
  const [settings, saveSettings] = usePracticePreferences(kind)
  const deck = useReviewDeck<Question>(reviewDeck)
  const { keyOf, save: saveToDeck, removeMissed: removeMissedFromDeck, questions: deckQuestions } = deck
  const onPersistMissed = useCallback((question: Question) => saveToDeck(question, "missed"), [saveToDeck])
  const session = useSessionProgress<Question>({
    t,
    defaultTargetCount: settings.targetCount,
    defaultPlayMode: settings.playMode,
    ...(reviewDeck && { questionKey: keyOf, onPersistMissed, onPersistMastered: removeMissedFromDeck }),
  })
  const { startReviewWith, resetSession, updatePacing } = session
  const [managerOpen, setManagerOpen] = useState(false)
  const startDeckReview = useCallback(() => {
    if (!deckQuestions.length) return
    startReviewWith(deckQuestions)
    announce(t(deckQuestions.length === 1 ? "reviewDeck.reviewStartedOne" : "reviewDeck.reviewStarted", { count: deckQuestions.length }))
  }, [deckQuestions, startReviewWith, announce, t])
  const hydrated = useHydrated()
  const autoReviewedRef = useRef(false)
  useEffect(() => {
    if (!hydrated || !reviewDeck || autoReviewedRef.current) return
    const params = new URLSearchParams(window.location.search)
    if (params.get("review") !== "1") return
    autoReviewedRef.current = true
    startDeckReview()
    params.delete("review")
    const qs = params.toString()
    window.history.replaceState(null, "", qs ? `${window.location.pathname}?${qs}` : window.location.pathname)
  }, [hydrated, reviewDeck, startDeckReview])
  const [focusCardOnMount, setFocusCardOnMount] = useState(false)
  const restart = useCallback(() => {
    setFocusCardOnMount(false)
    resetSession(settings.playMode, settings.targetCount)
  }, [resetSession, settings.playMode, settings.targetCount])
  const openManager = useCallback(() => setManagerOpen(true), [])
  const handleApplySettings = useCallback((next: PracticeSettingsByKind[Kind]) => {
    setFocusCardOnMount(false)
    saveSettings(next)
    if (hasSubjectSettingsChanged(settings, next)) resetSession(next.playMode, next.targetCount)
    else updatePacing(next.playMode, next.targetCount)
  }, [saveSettings, settings, resetSession, updatePacing])
  const renderSettingsContent = useCallback(
    (draft: PracticeSettingsByKind[Kind], update: (next: Partial<PracticeSettingsByKind[Kind]>) => void) => (
      <div className="space-y-3">
        <h3 className="text-sm font-medium">{t("practice.subject")}</h3>
        {renderSubjectSettings(draft, update, t)}
      </div>
    ),
    [renderSubjectSettings, t],
  )
  const cardSessionProps: PracticeCardSessionProps<Question> = { sessionId: session.sessionId, onSessionEvent: session.handleSessionEvent, reviewQuestions: session.reviewQuestions, onQuestionMissed: session.onQuestionMissed, onQuestionCorrect: session.onQuestionCorrect, disableNext: session.sessionComplete, focusOnMount: focusCardOnMount }
  return <GamePageLayout
    kicker={kicker}
    title={t(titleKey)}
    subtitle={t(subtitleKey)}
    configuration={formatConfiguration(settings, t)}
    progress={<SessionProgress {...session} />}
    topbarContent={reviewDeck && (
      <ReviewDeckBanner
        count={deck.count}
        reviewing={session.reviewing}
        inProgress={session.answeredCount > 0 && !session.sessionComplete}
        onStartReview={startDeckReview}
        onExitReview={restart}
        onManage={openManager}
        onPreload={preloadReviewDeckManagerDialog}
      />
    )}
    settingsTrigger={<PracticeSettings
      settings={settings}
      hasActiveSession={session.answeredCount > 0 && !session.sessionComplete}
      reviewing={session.reviewing}
      onApply={handleApplySettings}
    >
      {renderSettingsContent}
    </PracticeSettings>}
    stats={<StatsDisplay {...session} />}
  >
    {reviewDeck && managerOpen && (
      <ReviewDeckManagerDialog
        open={managerOpen}
        onOpenChange={setManagerOpen}
        kind={reviewDeck}
        onStartReview={startDeckReview}
      />
    )}
    {session.sessionComplete
      ? <SessionSummaryCard
          {...session.sessionSummaryProps}
          onReview={session.sessionSummaryProps.onReview ? () => { setFocusCardOnMount(true); session.sessionSummaryProps.onReview?.() } : undefined}
          onRestart={() => { setFocusCardOnMount(true); session.resetSession(settings.playMode, settings.targetCount) }}
          onSwitchToInfinite={() => { setFocusCardOnMount(true); saveSettings({ ...settings, playMode: "infinite" }); session.resetSession("infinite") }}
        />
      : renderGameCard(cardSessionProps, settings)}
  </GamePageLayout>
}
