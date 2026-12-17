"use client"

import { useEffect } from "react"
import { ErrorStateCard } from "@/components/error-state-card"
import { useI18n } from "@/lib/i18n"

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const { t } = useI18n()

  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <ErrorStateCard
      showHeader
      isError
      brandSubtitle={t("brand.subtitle")}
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
  )
}
