"use client"

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { GameCard } from "./game-card"
import { WordsSettingsOverlay } from "./words-settings-overlay"
import { MobileWordsetModal } from "./mobile-wordset-modal"
import { getWordsSubtitleKey } from "./words-subtitle"
import { Card, CardContent } from "@/components/ui/card"
import { StatsDisplay } from "@/components/game/stats-display"
import { SessionSummaryCard } from "@/components/game/session-summary-card"
import { GamePageLayout } from "@/components/layouts/game-page-layout"
import { PracticeSettingsTrigger } from "@/components/game/practice-settings-dialog"
import { SessionProgress } from "@/components/game/session-progress"
import { resolvePracticeFilter, type WordQuestion, type WordFilter, type CharacterGroup } from "@/lib/japanese/words"
import { getCharacterGroups, preloadKanaDictionary } from "@/lib/japanese/shared"
import { beginnerSettings } from "@/lib/practice-preferences"
import { usePracticePreferences } from "@/hooks/use-practice-preferences"
import { useSessionProgress } from "@/hooks/use-session-progress"
import { useMobileWordset } from "@/hooks/use-mobile-wordset"
import type { InitialWordQuestion } from "@/hooks/use-word-game"
import { useI18n } from "@/lib/i18n"
import type { GameMode, WordsGameType } from "@/types/game"

const questionKey = (question: WordQuestion) =>
  `${question.word?.type}:${question.word?.kana}:${question.word?.romaji}`

function BeginnerPresetSync({ onBeginnerPreset }: { onBeginnerPreset: () => void }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const appliedRef = useRef(false)
  const isBeginner = searchParams.get("preset") === "beginner"

  useEffect(() => {
    if (!isBeginner || appliedRef.current) return
    appliedRef.current = true
    onBeginnerPreset()
    if (searchParams.has("preset")) router.replace("/words", { scroll: false })
  }, [isBeginner, onBeginnerPreset, searchParams, router])

  return null
}

export interface WordsPracticeClientProps {
  initialCharacterGroups?: CharacterGroup[]
  initialQuestion?: InitialWordQuestion
}

export function WordsPracticeClient({ initialCharacterGroups, initialQuestion }: WordsPracticeClientProps) {
  const { t, lang } = useI18n()
  const [settings, saveSettings, applyEphemeral] = usePracticePreferences("words")
  const session = useSessionProgress<WordQuestion>({
    t,
    basePoints: 1,
    defaultTargetCount: settings.targetCount,
    defaultPlayMode: settings.playMode,
    questionKey,
  })

  const [characterGroups, setCharacterGroups] = useState<CharacterGroup[]>(() => initialCharacterGroups ?? [])
  const [groupsReady, setGroupsReady] = useState(() => Boolean(initialCharacterGroups?.length))
  const [groupError, setGroupError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [incorrectChars, setIncorrectChars] = useState<Map<string, { count: number; romaji: string }>>(new Map())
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
    preloadKanaDictionary()
    if (initialCharacterGroups?.length && attempt === 0) return
    let active = true
    getCharacterGroups()
      .then(groups => { if (active) { setCharacterGroups(groups); setGroupsReady(true) } })
      .catch(() => { if (active) setGroupError(true) })
    return () => { active = false }
  }, [attempt, initialCharacterGroups])

  const {
    gameType, isMobile, mobileConfirmOpen, downloadProgress, busy, downloadError,
    persisting, wordsetSizeMB, setGameType, confirmWordMode, cancelConfirm,
  } = useMobileWordset(lang, undefined, settings.gameType)

  const reset = useCallback((mode?: "infinite" | "session", count?: number) => {
    session.resetSession(mode, count)
    setIncorrectChars(new Map())
  }, [session])

  const applyBeginnerPreset = useCallback(() => {
    applyEphemeral(beginnerSettings)
    reset(beginnerSettings.playMode, beginnerSettings.targetCount)
  }, [applyEphemeral, reset])

  const apply = (mode: GameMode, nextType: WordsGameType, playMode: "session" | "infinite", targetCount: number, nextFilter: WordFilter) => {
    const subjectChanged = mode !== settings.mode || nextType !== gameType || JSON.stringify(nextFilter) !== JSON.stringify(filter)
    const pacingChanged = playMode !== session.playMode || targetCount !== session.settingsTargetCount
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
    settingsTrigger={<PracticeSettingsTrigger onClick={() => setSettingsOpen(true)} />}
    stats={<StatsDisplay {...session} />}
    footer={isMobile && gameType === "characters" ? <p className="text-sm leading-relaxed text-muted-foreground">{t("practice.mobileWords")}</p> : undefined}
  >
    <Suspense fallback={null}>
      <BeginnerPresetSync onBeginnerPreset={applyBeginnerPreset} />
    </Suspense>
    <WordsSettingsOverlay open={settingsOpen} onOpenChange={setSettingsOpen} mode={settings.mode} gameType={gameType} playMode={session.playMode} targetCount={session.settingsTargetCount} filter={filter} onApply={apply} characterGroups={characterGroups} hasActiveSession={session.answeredCount > 0 && !session.sessionComplete} reviewing={session.reviewing} />
    {session.sessionComplete && <SessionSummaryCard {...session.sessionSummaryProps} onRestart={() => reset()} onSwitchToInfinite={() => { saveSettings({ ...settings, playMode: "infinite" }); reset("infinite") }} incorrectChars={incorrectChars} incorrectCharsLabel={t("incorrectChars")} tableCharacterLabel={t("tableCharacter")} tableErrorsLabel={t("tableErrors")} />}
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
      : <GameCard sessionId={session.sessionId} mode={settings.mode} filter={practiceFilter} onSessionEvent={session.handleSessionEvent} onRequestOpenSettings={() => setSettingsOpen(true)} disableNext={session.sessionComplete} suppressFocus={settingsOpen || mobileConfirmOpen} gameType={gameType} initialQuestion={initialQuestion} onIncorrectCharsChange={setIncorrectChars} reviewQuestions={session.reviewQuestions} onQuestionMissed={session.onQuestionMissed} />}
    <MobileWordsetModal open={mobileConfirmOpen} title={t("words.downloadTitle")} message={`${t("words.downloadMessage")} (~${wordsetSizeMB}MB).`} progress={downloadProgress} busy={busy} error={downloadError ? t(downloadError) : null} statusMessage={t(persisting ? "words.downloadPersisting" : "words.downloading")} onCancel={() => { cancelConfirm(); saveSettings({ ...settings, gameType: "characters" }) }} onConfirm={confirmWordMode} confirmLabel={t(downloadError ? "words.downloadRetry" : "common.download")} cancelLabel={t("common.cancel")} confirmDisabled={busy} />
  </GamePageLayout>
}
