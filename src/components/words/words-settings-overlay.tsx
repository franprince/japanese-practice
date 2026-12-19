"use client"
import { useEffect, useRef, useState } from "react"
import { useI18n } from "@/lib/i18n"
import type { GameMode, WordsGameType } from "@/types/game"
import type { WordFilter, CharacterGroup } from "@/lib/japanese/words"
import { ModeSection } from "./settings/mode-section"
import { SessionSection } from "@/components/game/session-settings-section"
import { FilterSection } from "./settings/filter-section"
import { PracticeSettingsDialog } from "@/components/game/practice-settings-dialog"
import { pacingChangeRestartsSession } from "@/lib/core/game-session"
interface WordsSettingsOverlayProps {
  open: boolean; onOpenChange: (open: boolean) => void
  mode: GameMode; gameType: WordsGameType; playMode: "infinite" | "session"; targetCount: number; filter: WordFilter
  onApply: (mode: GameMode, gameType: WordsGameType, playMode: "infinite" | "session", targetCount: number, filter: WordFilter) => void
  characterGroups: CharacterGroup[]
  hasActiveSession?: boolean
  reviewing?: boolean
}
export function WordsSettingsOverlay(props: WordsSettingsOverlayProps) {
  return props.open ? <WordsSettingsDraft {...props} /> : null
}
function WordsSettingsDraft({ onOpenChange, mode, gameType, playMode, targetCount, filter, onApply, characterGroups, hasActiveSession = false, reviewing = false }: WordsSettingsOverlayProps) {
  const { t } = useI18n()
  const ref = useRef<HTMLDivElement>(null)
  const [localMode, setLocalMode] = useState(mode)
  const [localGameType, setLocalGameType] = useState(gameType)
  const [localPlayMode, setLocalPlayMode] = useState(playMode)
  const [localTargetCount, setLocalTargetCount] = useState(targetCount)
  const [localFilter, setLocalFilter] = useState(filter)
  const prevModeRef = useRef(localMode)

  useEffect(() => {
    const prevMode = prevModeRef.current
    prevModeRef.current = localMode
    if (localMode === "custom" && prevMode !== "custom") {
      ref.current?.scrollIntoView?.({ behavior: "smooth", block: "start" })
    }
  }, [localMode])

  const subjectChanged = localMode !== mode || localGameType !== gameType || JSON.stringify(localFilter) !== JSON.stringify(filter)
  const pacingChanged = localPlayMode !== playMode || localTargetCount !== targetCount
  const restarts = subjectChanged || (pacingChanged && pacingChangeRestartsSession({ reviewing, playMode }, localPlayMode))
  return <PracticeSettingsDialog open onOpenChange={onOpenChange} showRestartNotice={hasActiveSession && restarts} invalid={localMode === "custom" && !localFilter.selectedGroups.length} onApply={() => {
    onApply(localMode, localGameType, localPlayMode, localTargetCount, localFilter); onOpenChange(false)
  }}>
    <ModeSection
      mode={localMode}
      gameType={localGameType}
      onModeChange={setLocalMode}
      onGameTypeChange={setLocalGameType}
      afterSubject={localMode === "custom" ? <section className="space-y-3"><h3 className="font-semibold">{t("practice.advanced")}</h3>
        <FilterSection mode={localMode} gameType={localGameType} filter={localFilter} characterGroups={characterGroups} onFilterChange={setLocalFilter} sectionRef={ref} />
      </section> : null}
    />
    {localGameType === "words" && <p className="text-xs text-muted-foreground sm:text-sm">{t("practice.downloadHint")}</p>}
    <SessionSection playMode={localPlayMode} targetCount={localTargetCount} onPlayModeChange={setLocalPlayMode} onTargetCountChange={setLocalTargetCount} />
  </PracticeSettingsDialog>
}
