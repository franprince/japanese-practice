import { useAnnounce } from "@/components/ui/live-region"
import { Check, Copy } from 'lucide-react'
import { useReaderI18n as useI18n } from '../i18n'
import { useEffect, useRef, useState, type HTMLAttributes, type ReactNode } from 'react'
import type { FuriganaPart } from '../lib/japanese'

export { SpeakButton } from '@/components/ui/speak-button'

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
      announce(t('reader.copyBlocked'))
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
        announce(t('reader.copyBlocked'))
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
        <span className="text-xs text-destructive">
          {t('reader.copyBlocked')}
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
export function Skeleton({
  widths = ['100%'],
  className = '',
  barClassName = 'h-5',
}: {
  widths?: string[]
  className?: string
  barClassName?: string
}) {
  return (
    <div aria-hidden="true" className={`space-y-2 ${className}`}>
      {widths.map((width, i) => (
        <div key={i} style={{ width }} className={`max-w-full motion-safe:animate-pulse rounded-md bg-muted ${barClassName}`} />
      ))}
    </div>
  )
}

export function Card({
  children,
  className = '',
  ...props
}: { children: ReactNode; className?: string } & HTMLAttributes<HTMLElement>) {
  return (
    <section
      {...props}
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
