"use client"

import { useEffect, useRef, useState } from "react"
import { Volume2 } from "lucide-react"
import { useI18n } from "@/lib/i18n"
import { isSpeechAvailable, speak, stopSpeech } from "@/lib/speech"
import { cn } from "@/lib/core"

export interface SpeakButtonProps {
  text: string
  label?: string
  showLabel?: boolean
  className?: string
}

export function SpeakButton({ text, label, showLabel = false, className }: SpeakButtonProps) {
  const { t } = useI18n()
  const [status, setStatus] = useState<"idle" | "speaking" | "error">("idle")
  const [feedback, setFeedback] = useState<string>()
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const available = isSpeechAvailable()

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
    setFeedback(undefined)
    if (status === "speaking") {
      stopSpeech()
      setStatus("idle")
      return
    }
    speak(text, 0.9, {
      onStart: () => {
        setStatus("speaking")
        setFeedback(undefined)
      },
      onEnd: () => {
        setStatus("idle")
      },
      onError: (message) => {
        setStatus("error")
        setFeedback(message)
        timer.current = setTimeout(() => {
          setStatus("idle")
          setFeedback(undefined)
        }, 2500)
      },
    })
  }

  const buttonLabel = available ? (label ?? t("reader.listen")) : t("reader.noSpeech")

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
      {feedback && (
        <span role="status" aria-live="polite" className="text-xs text-destructive">
          {feedback}
        </span>
      )}
    </span>
  )
}
