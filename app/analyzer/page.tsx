"use client"
import dynamic from "next/dynamic"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { SiteHeader } from "@/components/layouts/site-header"
import { ErrorBoundary } from "@/components/error-boundary"
import { ErrorStateCard } from "@/components/error-state-card"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/lib/i18n"

// The analyzer reads location/localStorage on start and runs kuromoji in a worker, so it renders on the client only.
const ReaderApp = dynamic(() => import("@/features/reader/reader-app"), {
  ssr: false,
  loading: () => <p role="status" className="py-16 text-center text-muted-foreground">…</p>,
})

export default function ReaderPage() {
  const { t } = useI18n()
  return <>
    <SiteHeader label={t("home")} start={<Button asChild variant="ghost" className="min-h-11 gap-2 px-2 font-bold"><Link href="/"><ArrowLeft className="size-[18px]" aria-hidden="true" />{t("home")}</Link></Button>} />
    <main id="main-content" tabIndex={-1} className="flex-1 px-4 pb-16 pt-8 sm:px-6 sm:pt-10">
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
