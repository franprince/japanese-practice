import { useCallback, useEffect, useState } from "react"
import { useHydrated } from "./use-hydrated"
import { isPracticeSettings, practiceDefaults, practiceKey, type PracticeKind, type PracticeSettingsByKind } from "@/lib/practice-preferences"

const preferenceEvent = "kana-words-preference"

export interface UsePracticePreferencesOptions {
  hasAnswered?: boolean
}

function readStoredSettings<Kind extends PracticeKind>(kind: Kind): PracticeSettingsByKind[Kind] | null {
  try {
    const raw = localStorage.getItem(practiceKey(kind))
    if (raw === null) return null
    const parsed: unknown = JSON.parse(raw)
    return isPracticeSettings(kind, parsed) ? (parsed as PracticeSettingsByKind[Kind]) : null
  } catch {
    return null
  }
}

function writeStoredSettings<Kind extends PracticeKind>(kind: Kind, value: PracticeSettingsByKind[Kind]) {
  try {
    const key = practiceKey(kind)
    localStorage.setItem(key, JSON.stringify(value))
    window.dispatchEvent(new CustomEvent(preferenceEvent, { detail: key }))
  } catch {
    /* Practice remains usable without storage. */
  }
}

export function usePracticePreferences<Kind extends PracticeKind>(
  kind: Kind,
  initialOverride?: PracticeSettingsByKind[Kind],
  persistOverride = false,
  options?: UsePracticePreferencesOptions,
) {
  const defaultSettings = practiceDefaults[kind]
  const hydrated = useHydrated()
  // SSR and initial client hydration always start from deterministic defaults (or an explicit override).
  const [settings, setSettings] = useState<PracticeSettingsByKind[Kind]>(() => initialOverride ?? defaultSettings)
  const [reconciled, setReconciled] = useState(() => Boolean(initialOverride))
  const [userMutated, setUserMutated] = useState(false)

  // Reconcile differing localStorage preferences once post-hydration, only before the first answer.
  // Another tab's preference edits must not silently reconfigure an active session.
  if (hydrated && !reconciled) {
    setReconciled(true)
    if (!initialOverride && !options?.hasAnswered && !userMutated) {
      const stored = readStoredSettings(kind)
      if (stored && JSON.stringify(stored) !== JSON.stringify(defaultSettings)) {
        setSettings(stored)
      }
    }
  }

  const save = useCallback((value: PracticeSettingsByKind[Kind]) => {
    setUserMutated(true)
    setReconciled(true)
    setSettings(value)
    writeStoredSettings(kind, value)
  }, [kind])

  const applyEphemeral = useCallback((value: PracticeSettingsByKind[Kind]) => {
    setUserMutated(true)
    setReconciled(true)
    setSettings(value)
  }, [])

  useEffect(() => {
    if (initialOverride && persistOverride) writeStoredSettings(kind, initialOverride)
    try { localStorage.setItem("practice-last", kind) } catch { /* Practice remains usable without storage. */ }
  }, [kind, initialOverride, persistOverride])

  const ready = hydrated && reconciled

  return [settings, save, applyEphemeral, ready] as const
}
