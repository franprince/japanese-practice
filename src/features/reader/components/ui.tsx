import { useAnnounce } from "@/components/ui/live-region"
import { Check, Copy, Volume2 } from 'lucide-react'
import { useReaderI18n as useI18n, type ReaderTranslationKey } from '../i18n'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { FuriganaPart } from '../lib/japanese'
import { isSpeechAvailable, speak, stopSpeech, type SpeechErrorCode } from '../lib/speech'

export function IconButton({
  label,
  onClick,
  children,
  disabled,
  pressed,
  className = '',
}: {
  label: string
  onClick: () => void
  children: ReactNode
  disabled?: boolean
  pressed?: boolean
  className?: string
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-secondary hover:text-foreground disabled:pointer-events-none disabled:opacity-40 ${className}`}
    >
      {children}
    </button>
  )
}

export function CopyButton({ text, label }: { text: string; label?: string }) {
  const announce = useAnnounce()
  const { t } = useI18n()
  const [status, setStatus] = useState<'idle' | 'copied' | 'error'>('idle')
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => () => clearTimeout(timer.current), [])

  const scheduleReset = (ms: number) => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setStatus('idle'), ms)
  }

  const handleCopy = () => {
    if (!navigator.clipboard?.writeText) {
      setStatus('error')
      scheduleReset(2500)
      return
    }
    navigator.clipboard.writeText(text).then(
      () => {
        setStatus('copied')
        announce(t("reader.copied"))
        scheduleReset(1200)
      },
      () => {
        setStatus('error')
        scheduleReset(2500)
      },
    )
  }

  return (
    <span className="inline-flex items-center gap-1">
      <IconButton
        label={status === 'copied' ? t('reader.copied') : status === 'error' ? t('reader.copyFailed') : label ?? t('reader.copy')}
        onClick={handleCopy}
      >
        {status === 'copied' ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
      </IconButton>
      {status === 'error' && (
        <span role="status" aria-live="polite" className="text-xs text-destructive">
          {t('reader.copyBlocked')}
        </span>
      )}
    </span>
  )
}

const SPEECH_ERROR_KEYS: Record<SpeechErrorCode, ReaderTranslationKey> = {
  unavailable: 'reader.speech.errors.unavailable',
  playback_failed: 'reader.speech.errors.playback_failed',
}

export function SpeakButton({ text, label }: { text: string; label?: string }) {
  const { t } = useI18n()
  const [status, setStatus] = useState<'idle' | 'speaking' | 'error'>('idle')
  const [errorCode, setErrorCode] = useState<SpeechErrorCode>()
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const available = isSpeechAvailable()

  const speaking = useRef(false)

  useEffect(() => {
    speaking.current = status === 'speaking'
  }, [status])

  useEffect(() => () => {
    clearTimeout(timer.current)
    if (speaking.current) stopSpeech()
  }, [])

  const handleSpeak = () => {
    clearTimeout(timer.current)
    setErrorCode(undefined)
    if (status === 'speaking') {
      stopSpeech()
      setStatus('idle')
      return
    }
    speak(text, 0.9, {
      onStart: () => {
        setStatus('speaking')
        setErrorCode(undefined)
      },
      onEnd: () => {
        setStatus('idle')
      },
      onError: (code) => {
        setStatus('error')
        setErrorCode(code)
        timer.current = setTimeout(() => {
          setStatus('idle')
          setErrorCode(undefined)
        }, 2500)
      },
    })
  }

  return (
    <span className="inline-flex items-center gap-1">
      <IconButton
        label={available ? label ?? t('reader.listen') : t('reader.noSpeech')}
        pressed={status === 'speaking'}
        onClick={handleSpeak}
        disabled={!available}
        className={status === 'speaking' ? 'bg-primary-soft text-primary-soft-foreground hover:bg-primary-soft hover:text-primary-soft-foreground' : ''}
      >
        <Volume2 className={`size-4 ${status === 'speaking' ? 'animate-pulse' : ''}`} />
      </IconButton>
      {errorCode && (
        <span role="status" aria-live="polite" className="text-xs text-destructive">
          {t(SPEECH_ERROR_KEYS[errorCode])}
        </span>
      )}
    </span>
  )
}

export function Ruby({ parts }: { parts: FuriganaPart[] }) {
  return (
    <>
      {parts.map((p, i) =>
        p.rt ? (
          <ruby key={i}>
            {p.text}
            <rp>(</rp>
            <rt>{p.rt}</rt>
            <rp>)</rp>
          </ruby>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  )
}

const BADGE = {
  neutral: 'bg-secondary text-muted-foreground',
  accent: 'bg-primary-soft text-primary-soft-foreground',
  green: 'bg-success/10 text-success',
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: keyof typeof BADGE }) {
  return (
    <span className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-medium leading-none ${BADGE[tone]}`}>
      {children}
    </span>
  )
}

/** Placeholder bars for content that is still on its way; `widths` sets one bar per line. */
export function Skeleton({ widths = ['100%'], className = '' }: { widths?: string[]; className?: string }) {
  return (
    <div aria-hidden="true" className={`space-y-2 ${className}`}>
      {widths.map((width, i) => (
        <div key={i} style={{ width }} className="h-5 max-w-full animate-pulse rounded-md bg-muted" />
      ))}
    </div>
  )
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <section
      className={`ink-card ${className}`}
    >
      {children}
    </section>
  )
}

/** A pressable chip; its text names what it shows, so it needs no separate label. */
export function ToggleChip({
  pressed,
  onChange,
  children,
  label,
  title,
}: {
  pressed: boolean
  onChange: (v: boolean) => void
  children: ReactNode
  label?: string
  title?: string
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={label}
      title={title ?? label}
      onClick={() => onChange(!pressed)}
      className={`inline-flex h-8 items-center rounded-lg px-2.5 text-sm font-medium transition ${
        pressed
          ? 'bg-primary-soft text-primary-soft-foreground'
          : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
      }`}
    >
      {children}
    </button>
  )
}
