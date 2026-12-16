"use client"
import dynamic from "next/dynamic"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { SiteHeader } from "@/components/layouts/site-header"
import { ErrorBoundary } from "@/components/error-boundary"
import { ErrorStateCard } from "@/components/error-state-card"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { useI18n } from "@/lib/i18n"

function ReaderSkeleton() {
  const { t } = useI18n()
  return (
    <div role="status" aria-busy="true" className="reader mx-auto max-w-[75rem]">
      <span className="sr-only">{t("loading")}</span>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4" aria-hidden="true">
        <div className="space-y-2.5">
          <div className="h-6 w-24 rounded bg-muted motion-safe:animate-pulse" />
          <div className="h-9 w-48 rounded bg-muted sm:h-10 motion-safe:animate-pulse" />
        </div>
        <div className="h-10 w-56 rounded-xl border border-border bg-card motion-safe:animate-pulse" />
      </div>
      <div className="space-y-5" aria-hidden="true">
        <Card className="overflow-hidden py-0 gap-0">
          <div className="min-h-28 px-6 py-5 space-y-3">
            <div className="h-7 w-48 rounded bg-muted motion-safe:animate-pulse" />
            <div className="h-5 w-72 max-w-full rounded bg-muted/70 motion-safe:animate-pulse" />
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-border bg-background/50 px-3.5 py-2.5">
            <div className="size-10 rounded-[10px] border border-border bg-card motion-safe:animate-pulse" />
            <div className="h-7 w-24 rounded-full border border-border bg-card motion-safe:animate-pulse" />
            <div className="h-7 w-28 rounded-full border border-border bg-card motion-safe:animate-pulse" />
            <div className="ml-auto size-10 rounded-[10px] border border-border bg-card motion-safe:animate-pulse" />
          </div>
        </Card>
      </div>
    </div>
  )
}

// The analyzer reads location/localStorage on start and runs kuromoji in a worker, so it renders on the client only.
const ReaderApp = dynamic(() => import("@/features/reader/reader-app"), {
  ssr: false,
  loading: () => <ReaderSkeleton />,
})

export default function ReaderPage() {
  const { t } = useI18n()
  return <>
    <SiteHeader label={t("home")} start={<Button asChild variant="ghost" className="min-h-11 gap-2 px-2 font-bold"><Link href="/"><ArrowLeft className="size-[18px]" aria-hidden="true" />{t("home")}</Link></Button>} />
    <main className="flex-1 px-4 pb-16 pt-8 sm:px-6 sm:pt-10">
      <div className="mx-auto max-w-[75rem]">
        <ErrorBoundary
          fallback={({ reset }) => (
            <ErrorStateCard
              isError
              showHeader={false}
              kickerJa="エラー"
              kicker={t("error.kicker")}
              title={t("error.title")}
              description={t("error.description")}
              retryLabel={t("error.retry")}
              onRetry={reset}
              homeLabel={t("error.backHome")}
              homeHref="/"
              kanjiGrid={["一", "時", "停", "止"]}
            />
          )}
        >
          <ReaderApp title={t("reader.title")} />
        </ErrorBoundary>
      </div>
    </main>
  </>
}
