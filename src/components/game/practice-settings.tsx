"use client"
import dynamic from "next/dynamic"
import { memo, useCallback, useState, type ReactNode } from "react"
import { PracticeSettingsTrigger } from "./practice-settings-trigger"
import { SessionSection } from "@/components/game/session-settings-section"
import { hasSubjectSettingsChanged, type CommonPracticeSettings } from "@/lib/practice-preferences"
import { pacingChangeRestartsSession } from "@/lib/core/game-session"

const PracticeSettingsDialog = dynamic(
  () => import("./practice-settings-dialog").then((m) => m.PracticeSettingsDialog),
  { ssr: false },
)
const preloadPracticeSettingsDialog = () => { import("./practice-settings-dialog").catch(() => {}) }

function PracticeSettingsInner<Settings extends CommonPracticeSettings>({ settings, onApply, hasActiveSession = false, reviewing = false, children }: {
  settings: Settings
  onApply: (settings: Settings) => void
  hasActiveSession?: boolean
  reviewing?: boolean
  children: (draft: Settings, update: (next: Partial<Settings>) => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const openDialog = useCallback(() => setOpen(true), [])
  const closeDialog = useCallback(() => setOpen(false), [])
  return <><PracticeSettingsTrigger onClick={openDialog} onPreload={preloadPracticeSettingsDialog} />
    {open && <SettingsDraft settings={settings} onApply={onApply} hasActiveSession={hasActiveSession} reviewing={reviewing} onClose={closeDialog}>{children}</SettingsDraft>}
  </>
}

export const PracticeSettings = memo(PracticeSettingsInner) as typeof PracticeSettingsInner
function SettingsDraft<Settings extends CommonPracticeSettings>({ settings, onApply, hasActiveSession, reviewing, onClose, children }: {
  settings: Settings
  onApply: (settings: Settings) => void
  hasActiveSession: boolean
  reviewing: boolean
  onClose: () => void
  children: (draft: Settings, update: (next: Partial<Settings>) => void) => ReactNode
}) {
  const [draft, setDraft] = useState(settings)
  const update = (next: Partial<Settings>) => setDraft(previous => ({ ...previous, ...next }))
  const changed = JSON.stringify(draft) !== JSON.stringify(settings)
  const pacingChanged = draft.playMode !== settings.playMode || draft.targetCount !== settings.targetCount
  const restarts = hasSubjectSettingsChanged(settings, draft) || (pacingChanged && pacingChangeRestartsSession({ reviewing, playMode: settings.playMode }, draft.playMode))
  return <PracticeSettingsDialog
    open
    onOpenChange={onClose}
    showRestartNotice={hasActiveSession && restarts}
    onApply={() => { if (changed) onApply(draft); onClose() }}
  >
    {children(draft, update)}
    <SessionSection
      playMode={draft.playMode}
      targetCount={draft.targetCount}
      onPlayModeChange={playMode => update({ playMode } as Partial<Settings>)}
      onTargetCountChange={targetCount => update({ targetCount } as Partial<Settings>)}
    />
  </PracticeSettingsDialog>
}
