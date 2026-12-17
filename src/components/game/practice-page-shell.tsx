"use client"

import { useCallback, useEffect, useRef, type ReactNode } from "react"
import { GamePageLayout } from "@/components/layouts/game-page-layout"
import { practiceHeaderPlaceholders } from "@/components/game/practice-ready"
import { PracticeSettings } from "@/components/game/practice-settings"
import { ReviewDeckBanner } from "@/components/game/review-deck-banner"
import { SessionProgress } from "@/components/game/session-progress"
import { SessionSummaryCard } from "@/components/game/session-summary-card"
import { StatsDisplay } from "@/components/game/stats-display"
import { useHydrated } from "@/hooks/use-hydrated"
import { usePracticePreferences } from "@/hooks/use-practice-preferences"
import { useReviewDeck } from "@/hooks/use-review-deck"
import { useSessionProgress } from "@/hooks/use-session-progress"
import type { PracticeReviewProps } from "@/hooks/use-mistake-review"
import type { GameSessionProps } from "@/lib/core/game-session"
import { useI18n, type TranslationKey } from "@/lib/i18n"
import type { PracticeKind, PracticeSettingsByKind } from "@/lib/practice-preferences"
import type { KanjiEntry } from "@/types/japanese"
import { kanjiReviewKey } from "@/lib/review-deck"

export type PracticeCardSessionProps<Question> = GameSessionProps & PracticeReviewProps<Question> & { disableNext: boolean }

export interface PracticePageShellProps<Kind extends PracticeKind, Question> {
  kind: Kind
  kicker: string
  titleKey: TranslationKey
  subtitleKey: TranslationKey
  persistReviewDeck?: boolean
  formatConfiguration: (settings: PracticeSettingsByKind[Kind], t: (key: TranslationKey) => string) => string
  renderSubjectSettings: (draft: PracticeSettingsByKind[Kind], update: (next: Partial<PracticeSettingsByKind[Kind]>) => void, t: (key: TranslationKey) => string) => ReactNode
  renderGameCard: (sessionProps: PracticeCardSessionProps<Question>, settings: PracticeSettingsByKind[Kind]) => ReactNode
}

export function PracticePageShell<Kind extends PracticeKind, Question>(props: PracticePageShellProps<Kind, Question>) {
  const ready = useHydrated()
  const { t } = useI18n()
  if (!ready) {
    return (
      <GamePageLayout
        kicker={props.kicker}
        title={t(props.titleKey)}
        subtitle={t(props.subtitleKey)}
        {...practiceHeaderPlaceholders}
      >
        {null}
      </GamePageLayout>
    )
  }
  return props.persistReviewDeck && props.kind === "kanji" ? (
    <KanjiPracticePageContent {...(props as unknown as PracticePageShellProps<"kanji", KanjiEntry>)} />
  ) : (
    <PracticePageContent {...props} />
  )
}

function KanjiPracticePageContent({
  kind,
  kicker,
  titleKey,
  subtitleKey,
  formatConfiguration,
  renderSubjectSettings,
  renderGameCard,
}: PracticePageShellProps<"kanji", KanjiEntry>) {
  const { t } = useI18n()
  const [settings, saveSettings] = usePracticePreferences(kind)
  const kanjiDeck = useReviewDeck("kanji")
  const onPersistMissed = useCallback((entry: KanjiEntry) => kanjiDeck.save(entry, "missed"), [kanjiDeck])
  const onPersistMastered = useCallback((entry: KanjiEntry) => kanjiDeck.remove(entry), [kanjiDeck])
  const session = useSessionProgress<KanjiEntry>({
    t,
    defaultTargetCount: settings.targetCount,
    defaultPlayMode: settings.playMode,
    questionKey: kanjiReviewKey,
    onPersistMissed,
    onPersistMastered,
  })
  const autoReviewedRef = useRef(false)
  useEffect(() => {
    if (autoReviewedRef.current || typeof window === "undefined") return
    const params = new URLSearchParams(window.location.search)
    if (params.get("review") !== "1") return
    autoReviewedRef.current = true
    if (kanjiDeck.questions.length > 0) {
      session.startReviewWith(kanjiDeck.questions)
    }
    params.delete("review")
    const qs = params.toString()
    window.history.replaceState(null, "", qs ? `${window.location.pathname}?${qs}` : window.location.pathname)
  }, [kanjiDeck.questions, session])

  const cardSessionProps: PracticeCardSessionProps<KanjiEntry> = {
    sessionId: session.sessionId,
    onSessionEvent: session.handleSessionEvent,
    reviewQuestions: session.reviewQuestions,
    onQuestionMissed: session.onQuestionMissed,
    onQuestionCorrect: session.onQuestionCorrect,
    disableNext: session.sessionComplete,
  }
  return <GamePageLayout
    kicker={kicker}
    title={t(titleKey)}
    subtitle={t(subtitleKey)}
    configuration={formatConfiguration(settings, t)}
    progress={<SessionProgress {...session} />}
    topbarContent={
      <ReviewDeckBanner
        count={kanjiDeck.count}
        reviewing={session.reviewing}
        onStartReview={() => session.startReviewWith(kanjiDeck.questions)}
        onExitReview={() => session.resetSession()}
      />
    }
    settingsTrigger={<PracticeSettings settings={settings} onApply={next => { saveSettings(next); session.resetSession(next.playMode, next.targetCount) }}>
      {(draft, update) => <div className="space-y-3">
        <h3 className="text-sm font-medium">{t("practice.subject")}</h3>
        {renderSubjectSettings(draft, update, t)}
      </div>}
    </PracticeSettings>}
    stats={<StatsDisplay {...session} />}
  >
    {session.sessionComplete && <SessionSummaryCard {...session.sessionSummaryProps} onRestart={() => session.resetSession()} onSwitchToInfinite={() => { saveSettings({ ...settings, playMode: "infinite" }); session.resetSession("infinite") }} />}
    {renderGameCard(cardSessionProps, settings)}
  </GamePageLayout>
}

function PracticePageContent<Kind extends PracticeKind, Question>({ kind, kicker, titleKey, subtitleKey, formatConfiguration, renderSubjectSettings, renderGameCard }: PracticePageShellProps<Kind, Question>) {
  const { t } = useI18n()
  const [settings, saveSettings] = usePracticePreferences(kind)
  const session = useSessionProgress<Question>({ t, defaultTargetCount: settings.targetCount, defaultPlayMode: settings.playMode })
  const cardSessionProps: PracticeCardSessionProps<Question> = { sessionId: session.sessionId, onSessionEvent: session.handleSessionEvent, reviewQuestions: session.reviewQuestions, onQuestionMissed: session.onQuestionMissed, onQuestionCorrect: session.onQuestionCorrect, disableNext: session.sessionComplete }
  return <GamePageLayout
    kicker={kicker}
    title={t(titleKey)}
    subtitle={t(subtitleKey)}
    configuration={formatConfiguration(settings, t)}
    progress={<SessionProgress {...session} />}
    settingsTrigger={<PracticeSettings settings={settings} onApply={next => { saveSettings(next); session.resetSession(next.playMode, next.targetCount) }}>
      {(draft, update) => <div className="space-y-3">
        <h3 className="text-sm font-medium">{t("practice.subject")}</h3>
        {renderSubjectSettings(draft, update, t)}
      </div>}
    </PracticeSettings>}
    stats={<StatsDisplay {...session} />}
  >
    {session.sessionComplete && <SessionSummaryCard {...session.sessionSummaryProps} onRestart={() => session.resetSession()} onSwitchToInfinite={() => { saveSettings({ ...settings, playMode: "infinite" }); session.resetSession("infinite") }} />}
    {renderGameCard(cardSessionProps, settings)}
  </GamePageLayout>
}
