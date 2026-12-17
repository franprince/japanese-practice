"use client"
import type { ReactNode } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { useHydrated } from "@/hooks/use-hydrated"
import { useI18n } from "@/lib/i18n"

// Header chrome placeholders keep layout height stable before hydration without mounting preference hooks.
export const practiceHeaderPlaceholders = {
  configuration: <span className="inline-block h-4 w-36 rounded bg-muted align-middle motion-safe:animate-pulse" aria-hidden="true" />,
  settingsTrigger: <div className="h-10 w-24 shrink-0 rounded-md bg-muted motion-safe:animate-pulse" aria-hidden="true" />,
  progress: <div className="h-4 w-full rounded-full bg-muted motion-safe:animate-pulse" aria-hidden="true" />,
  stats: <div className="h-4 w-44 rounded bg-muted motion-safe:animate-pulse" aria-hidden="true" />,
}

// Mount session cards after stored settings become available; never replace an active session on hydration.
export function PracticeReady({ children }: { children: ReactNode }) {
  const ready = useHydrated()
  const { t } = useI18n()
  if (ready) return children

  return (
    <div aria-busy="true">
      <p className="sr-only" role="status" aria-live="polite">{t("loading")}</p>
      <Card className="border-border/50 bg-card/80 backdrop-blur-sm" aria-hidden="true">
        <CardContent className="flex min-h-[22rem] flex-col items-center justify-center space-y-6 py-12">
          <div className="h-14 w-48 rounded-lg bg-muted motion-safe:animate-pulse" />
          <div className="h-12 w-full max-w-md rounded-lg bg-muted motion-safe:animate-pulse" />
          <div className="h-11 w-32 rounded-md bg-muted motion-safe:animate-pulse" />
        </CardContent>
      </Card>
    </div>
  )
}
