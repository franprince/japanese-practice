"use client"

import type { ReactNode } from "react"
import { GamePageLayout } from "@/components/layouts/game-page-layout"
import { practiceHeaderPlaceholders } from "@/components/game/practice-ready"
import { PracticeSettings } from "@/components/game/practice-settings"
import { SessionProgress } from "@/components/game/session-progress"
import { SessionSummaryCard } from "@/components/game/session-summary-card"
import { StatsDisplay } from "@/components/game/stats-display"
import { useHydrated } from "@/hooks/use-hydrated"
import { usePracticePreferences } from "@/hooks/use-practice-preferences"
import { useSessionProgress } from "@/hooks/use-session-progress"
import type { PracticeReviewProps } from "@/hooks/use-mistake-review"
import type { GameSessionProps } from "@/lib/core/game-session"
import { useI18n, type TranslationKey } from "@/lib/i18n"
import { hasSubjectSettingsChanged, type PracticeKind, type PracticeSettingsByKind } from "@/lib/practice-preferences"

type PracticeCardSessionProps<Question> = GameSessionProps & PracticeReviewProps<Question> & { disableNext: boolean }

export interface PracticePageShellProps<Kind extends PracticeKind, Question> {
  kind: Kind
  kicker: string
  titleKey: TranslationKey
  subtitleKey: TranslationKey
  formatConfiguration: (settings: PracticeSettingsByKind[Kind], t: (key: TranslationKey) => string) => ReactNode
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
  return <PracticePageContent {...props} />
}

function PracticePageContent<Kind extends PracticeKind, Question>({ kind, kicker, titleKey, subtitleKey, formatConfiguration, renderSubjectSettings, renderGameCard }: PracticePageShellProps<Kind, Question>) {
  const { t } = useI18n()
  const [settings, saveSettings] = usePracticePreferences(kind)
  const session = useSessionProgress<Question>({ t, defaultTargetCount: settings.targetCount, defaultPlayMode: settings.playMode })
  const cardSessionProps: PracticeCardSessionProps<Question> = { sessionId: session.sessionId, onSessionEvent: session.handleSessionEvent, reviewQuestions: session.reviewQuestions, onQuestionMissed: session.onQuestionMissed, disableNext: session.sessionComplete }
  return <GamePageLayout
    kicker={kicker}
    title={t(titleKey)}
    subtitle={t(subtitleKey)}
    configuration={formatConfiguration(settings, t)}
    progress={<SessionProgress {...session} />}
    settingsTrigger={<PracticeSettings
      settings={settings}
      hasActiveSession={session.answeredCount > 0 && !session.sessionComplete}
      reviewing={session.reviewing}
      onApply={next => {
        saveSettings(next)
        if (hasSubjectSettingsChanged(settings, next)) session.resetSession(next.playMode, next.targetCount)
        else session.updatePacing(next.playMode, next.targetCount)
      }}
    >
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
