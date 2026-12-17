"use client"

import { SiteHeader } from "@/components/layouts/site-header"
import { ErrorBoundary } from "@/components/error-boundary"
import { ReaderI18nProvider, useReaderI18n } from "@/features/reader/i18n"
import { clearInvalidReaderStorage } from "@/features/reader/lib/storage"
import ReaderApp from "@/features/reader/reader-app"
import type { Language } from "@/lib/i18n"

function ReaderPageContent() {
  const { t } = useReaderI18n()
  return (
    <ErrorBoundary onReset={clearInvalidReaderStorage}>
      <ReaderApp title={t("reader.title")} />
    </ErrorBoundary>
  )
}

export function ReaderPageClient({
  initialLang,
  initialMessages,
}: {
  initialLang: Language
  initialMessages: Record<string, string>
}) {
  return (
    <>
      <SiteHeader showModules />
      <main id="main-content" tabIndex={-1} className="flex-1 px-4 pb-16 pt-8 sm:px-6 sm:pt-10">
        <div className="mx-auto max-w-[75rem]">
          <ReaderI18nProvider initialLang={initialLang} initialMessages={initialMessages}>
            <ReaderPageContent />
          </ReaderI18nProvider>
        </div>
      </main>
    </>
  )
}
