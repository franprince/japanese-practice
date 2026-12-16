"use client"

import { useI18n } from "@/lib/i18n"

/** Visually hidden until keyboard focus; jumps directly to #main-content. */
export function SkipLink() {
  const { t } = useI18n()

  return (
    <a
      href="#main-content"
      className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-md focus:border focus:border-border focus:bg-card focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-foreground focus:shadow-lg"
    >
      {t("a11y.skipToMain")}
    </a>
  )
}
