"use client"

import Link from "next/link"
import { ArrowLeft, RotateCw } from "lucide-react"
import { SiteHeader } from "@/components/layouts/site-header"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/core"
import { useOptionalI18n } from "@/lib/i18n"

const FALLBACK_ERROR_COPY = {
  brandSubtitle: "cuaderno de práctica",
  kicker: "Algo salió mal",
  title: "Algo interrumpió tu práctica.",
  description:
    "Tu progreso guardado está seguro. Intenta recargar esta pantalla o vuelve al inicio para elegir otro ejercicio.",
  retry: "Intentar de nuevo",
  backHome: "Volver al inicio",
} as const

export interface ErrorStateCardProps {
  /** Short Japanese label shown at the start of the kicker (e.g. "エラー" or "404"). */
  kickerJa: string
  /** Localized kicker text; omitted if identical to kickerJa to avoid duplication. */
  kicker?: string
  /** Main recovery heading. The final word is accented in red ink when space-separated. */
  title: string
  /** Plain-language explanation and next-step guidance. */
  description: string
  /** Label for the optional retry action button. */
  retryLabel?: string
  /** Callback invoked when the user clicks the retry button. */
  onRetry?: () => void
  /** Label for the home navigation link. */
  homeLabel: string
  /** Destination URL for the home navigation link (defaults to "/"). */
  homeHref?: string
  /** Four decorative characters rendered in the 2x2 genkō yōshi grid. */
  kanjiGrid?: readonly [string, string, string, string]
  /** When true (default), marks the recovery card with role="alert". */
  isError?: boolean
  /** When true, renders the shared SiteHeader above a centered full-page <main>. */
  showHeader?: boolean
  /** When true, uses a plain <a> tag instead of Next.js <Link> (for global-error.tsx). */
  useNativeHomeLink?: boolean
  /** Localized subtitle shown below the brand name in the header. */
  brandSubtitle?: string
  className?: string
}

const DEFAULT_KANJI_GRID: readonly [string, string, string, string] = ["一", "時", "停", "止"]

function HighlightedHeadline({ text }: { text: string }) {
  const match = text.match(/^(.*\s)(\S+?)([.。!！]?)$/u)
  if (!match) return <>{text}</>
  return (
    <>
      {match[1]}
      <span className="text-primary">{match[2]}</span>
      {match[3]}
    </>
  )
}

export function BrandMark({ useNativeLink, subtitle = FALLBACK_ERROR_COPY.brandSubtitle }: { useNativeLink?: boolean; subtitle?: string }) {
  const content = (
    <>
      <span
        lang="ja"
        className="flex items-center border-r border-border px-3.5 py-1.5 font-hand text-[22px] font-semibold tracking-[0.06em]"
      >
        日本語 練習
      </span>
      <span className="hidden flex-col justify-center px-3 py-1 text-[11px] leading-[1.3] text-muted-foreground sm:flex">
        <span>Nihongo Renshū</span>
        <span>{subtitle}</span>
      </span>
    </>
  )

  if (useNativeLink) {
    return (
      // eslint-disable-next-line @next/next/no-html-link-for-pages
      <a href="/" className="flex items-stretch border border-border bg-card no-underline">
        {content}
      </a>
    )
  }

  return (
    <Link href="/" className="flex items-stretch border border-border bg-card no-underline">
      {content}
    </Link>
  )
}

export function ErrorStateCard({
  kickerJa,
  kicker,
  title,
  description,
  retryLabel,
  onRetry,
  homeLabel,
  homeHref = "/",
  kanjiGrid = DEFAULT_KANJI_GRID,
  isError = true,
  showHeader = false,
  useNativeHomeLink = false,
  brandSubtitle,
  className,
}: ErrorStateCardProps) {
  const showKickerSuffix = Boolean(kicker && kicker !== kickerJa)
  const hasRetry = Boolean(onRetry && retryLabel)

  const homeButtonContent = (
    <>
      <ArrowLeft className="size-4" aria-hidden="true" />
      <span>{homeLabel}</span>
    </>
  )

  const card = (
    <section
      role={isError ? "alert" : undefined}
      aria-labelledby="error-state-heading"
      className={cn("ink-card w-full max-w-3xl p-8 sm:p-12", className)}
    >
      <div className="flex flex-col gap-8 md:flex-row md:items-center md:justify-between md:gap-12">
        <div className="flex-1 space-y-4">
          <p className="inline-flex items-center gap-2 text-xs font-medium tracking-wide text-primary sm:text-sm">
            <span lang="ja" className="font-hand text-sm font-semibold sm:text-base">
              {kickerJa}
            </span>
            {showKickerSuffix && (
              <>
                <span aria-hidden="true">—</span>
                <span>{kicker}</span>
              </>
            )}
          </p>
          <h1
            id="error-state-heading"
            className="font-hand text-3xl font-bold leading-[1.15] tracking-tight text-foreground sm:text-4xl"
          >
            <HighlightedHeadline text={title} />
          </h1>
          <p className="max-w-md text-sm leading-relaxed text-muted-foreground sm:text-base">
            {description}
          </p>
        </div>

        <div aria-hidden="true" className="shrink-0 self-start md:self-center">
          <div className="grid grid-cols-2 bg-card">
            {kanjiGrid.map((ch, idx) => (
              <span
                key={`${ch}-${idx}`}
                lang="ja"
                className={cn(
                  "genko-cell genko-trace flex size-[72px] select-none items-center justify-center font-hand text-3xl sm:size-20 sm:text-4xl",
                  idx % 2 === 1 && "-ml-[1.5px]",
                  idx >= 2 && "-mt-[1.5px]",
                )}
              >
                {ch}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-9 flex flex-wrap items-center gap-3.5 border-t border-border pt-7">
        {hasRetry && (
          <Button
            type="button"
            onClick={onRetry}
            className="ink-button min-h-11 gap-2 px-5"
          >
            <RotateCw className="size-4" aria-hidden="true" />
            <span>{retryLabel}</span>
          </Button>
        )}

        <Button
          asChild
          variant={hasRetry ? "outline" : "default"}
          className="ink-button min-h-11 gap-2 px-5"
        >
          {useNativeHomeLink ? (
            <a href={homeHref}>{homeButtonContent}</a>
          ) : (
            <Link href={homeHref}>{homeButtonContent}</Link>
          )}
        </Button>
      </div>
    </section>
  )

  if (!showHeader) {
    return (
      <div className="flex flex-1 items-center justify-center py-8 sm:py-12">
        {card}
      </div>
    )
  }

  return (
    <>
      <SiteHeader start={<BrandMark useNativeLink={useNativeHomeLink} subtitle={brandSubtitle} />} />
      <main id="main-content" tabIndex={-1} className="flex flex-1 items-center justify-center px-4 py-12 sm:px-6">
        {card}
      </main>
    </>
  )
}

export interface DefaultErrorStateCardProps {
  onRetry?: () => void
  showHeader?: boolean
  homeHref?: string
  className?: string
}

export function DefaultErrorStateCard({
  onRetry,
  showHeader = false,
  homeHref = "/",
  className,
}: DefaultErrorStateCardProps) {
  const i18n = useOptionalI18n()
  const t = i18n?.t

  return (
    <ErrorStateCard
      showHeader={showHeader}
      isError
      brandSubtitle={t ? t("brand.subtitle") : FALLBACK_ERROR_COPY.brandSubtitle}
      kickerJa="エラー"
      kicker={t ? t("error.kicker") : FALLBACK_ERROR_COPY.kicker}
      title={t ? t("error.title") : FALLBACK_ERROR_COPY.title}
      description={t ? t("error.description") : FALLBACK_ERROR_COPY.description}
      retryLabel={t ? t("error.retry") : FALLBACK_ERROR_COPY.retry}
      onRetry={onRetry}
      homeLabel={t ? t("error.backHome") : FALLBACK_ERROR_COPY.backHome}
      homeHref={homeHref}
      kanjiGrid={DEFAULT_KANJI_GRID}
      className={className}
    />
  )
}
