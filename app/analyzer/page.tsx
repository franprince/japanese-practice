"use client"
import { SiteHeader } from "@/components/layouts/site-header"
import { ErrorBoundary } from "@/components/error-boundary"
import { clearInvalidReaderStorage } from "@/features/reader/lib/storage"
import ReaderApp from "@/features/reader/reader-app"
import { useI18n } from "@/lib/i18n"

export default function ReaderPage() {
  const { t } = useI18n()
  return <>
    <SiteHeader showModules />
    <main id="main-content" tabIndex={-1} className="flex-1 px-4 pb-16 pt-8 sm:px-6 sm:pt-10">
      <div className="mx-auto max-w-[75rem]">
        <ErrorBoundary onReset={clearInvalidReaderStorage}>
          <ReaderApp title={t("reader.title")} />
        </ErrorBoundary>
      </div>
    </main>
  </>
}
