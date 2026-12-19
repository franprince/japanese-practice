"use client"

import { memo, useEffect, useRef, useState, useSyncExternalStore } from "react"
import { Volume2 } from "lucide-react"
import { useI18n, type TranslationKey } from "@/lib/i18n"
import {
  getJapaneseVoiceStatus,
  speak,
  stopSpeech,
  subscribeJapaneseVoiceStatus,
  type JapaneseVoiceStatus,
  type SpeechErrorCode,
} from "@/lib/speech"
import { cn } from "@/lib/core"
import { useAnnounce } from "./live-region"

const SPEECH_ERROR_KEYS: Record<SpeechErrorCode, TranslationKey> = {
  unavailable: "speech.errors.unavailable",
  playback_failed: "speech.errors.playback_failed",
}

const getServerVoiceStatus = (): JapaneseVoiceStatus => "unsupported"

export interface SpeakButtonProps {
  text: string
  label?: string
  showLabel?: boolean
  className?: string
}

export const SpeakButton = memo(function SpeakButton({ text, label, showLabel = false, className }: SpeakButtonProps) {
  const { t } = useI18n()
  const announce = useAnnounce()
  const [status, setStatus] = useState<"idle" | "speaking" | "error">("idle")
  const [errorCode, setErrorCode] = useState<SpeechErrorCode>()
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const voiceStatus = useSyncExternalStore(
    subscribeJapaneseVoiceStatus,
    getJapaneseVoiceStatus,
    getServerVoiceStatus,
  )
  const available = voiceStatus === "available"

  const speaking = useRef(false)

  useEffect(() => {
    speaking.current = status === "speaking"
  }, [status])

  useEffect(() => () => {
    clearTimeout(timer.current)
    if (speaking.current) stopSpeech()
  }, [])

  const handleSpeak = () => {
    clearTimeout(timer.current)
    setErrorCode(undefined)
    if (status === "speaking") {
      stopSpeech()
      setStatus("idle")
      return
    }
    speak(text, 0.9, {
      onStart: () => {
        setStatus("speaking")
        setErrorCode(undefined)
      },
      onEnd: () => {
        setStatus("idle")
      },
      onError: (code) => {
        setStatus("error")
        setErrorCode(code)
        announce(t(SPEECH_ERROR_KEYS[code]))
        timer.current = setTimeout(() => {
          setStatus("idle")
          setErrorCode(undefined)
        }, 2500)
      },
    })
  }

  const buttonLabel =
    voiceStatus === "available"
      ? (label ?? t("speech.listen"))
      : voiceStatus === "no_ja_voice"
        ? t("speech.noJapaneseVoice")
        : t("speech.noSpeech")

  return (
    <span className="inline-flex items-center gap-1">
      <button
        type="button"
        title={buttonLabel}
        aria-label={showLabel ? undefined : buttonLabel}
        aria-pressed={status === "speaking"}
        onClick={handleSpeak}
        disabled={!available}
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-secondary hover:text-foreground disabled:pointer-events-none disabled:opacity-40",
          showLabel ? "h-8 gap-1.5 px-2.5 text-xs font-medium" : "size-8",
          status === "speaking" && "bg-primary-soft text-primary-soft-foreground hover:bg-primary-soft hover:text-primary-soft-foreground",
          className,
        )}
      >
        <Volume2 className={cn("size-4", status === "speaking" && "animate-pulse")} aria-hidden="true" />
        {showLabel && <span>{buttonLabel}</span>}
      </button>
      {errorCode && (
        <span className="text-xs text-destructive">
          {t(SPEECH_ERROR_KEYS[errorCode])}
        </span>
      )}
    </span>
  )
})
