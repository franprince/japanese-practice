"use client"
import { SiteHeader } from "@/components/layouts/site-header"
import { ErrorBoundary } from "@/components/error-boundary"
import { ErrorStateCard } from "@/components/error-state-card"
import { clearInvalidReaderStorage } from "@/features/reader/lib/storage"
import ReaderApp from "@/features/reader/reader-app"
import { useI18n } from "@/lib/i18n"

export default function ReaderPage() {
  const { t } = useI18n()
  return <>
    <SiteHeader showModules />
    <main id="main-content" tabIndex={-1} className="flex-1 px-4 pb-16 pt-8 sm:px-6 sm:pt-10">
      <div className="mx-auto max-w-[75rem]">
        <ErrorBoundary
          onReset={clearInvalidReaderStorage}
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
