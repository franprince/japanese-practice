"use client"

import { ErrorStateCard } from "@/components/error-state-card"
import { useI18n } from "@/lib/i18n"

export default function NotFoundPage() {
  const { t } = useI18n()

  return (
    <ErrorStateCard
      showHeader
      isError={false}
      brandSubtitle={t("brand.subtitle")}
      kickerJa="404"
      kicker={t("notFound.kicker")}
      title={t("notFound.title")}
      description={t("notFound.description")}
      homeLabel={t("error.backHome")}
      homeHref="/"
      kanjiGrid={["４", "０", "４", "？"]}
    />
  )
}
