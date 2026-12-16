"use client"
import type { ReactNode } from "react"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { SiteHeader } from "@/components/layouts/site-header"
import { useHydrated } from "@/hooks/use-hydrated"
import { useI18n } from "@/lib/i18n"

// Mount sessions after stored settings become available; never replace an active session on hydration.
export function PracticeReady({ children }: { children: ReactNode }) {
  const ready = useHydrated()
  const { t } = useI18n()
  if (ready) return children

  return (
    <>
      <SiteHeader
        label={t("home")}
        start={
          <Button asChild variant="ghost" className="min-h-11 gap-2 px-2 font-bold">
            <Link href="/">
              <ArrowLeft className="size-[18px]" aria-hidden="true" />
              {t("home")}
            </Link>
          </Button>
        }
      />
      <main className="flex-1 px-4 pb-16 pt-8 sm:pt-10" role="status" aria-busy="true">
        <span className="sr-only">{t("loading")}</span>
        <div className="mx-auto w-full max-w-[60rem]" aria-hidden="true">
          <div className="mb-5 space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="min-w-0 space-y-2.5">
                <div className="h-5 w-28 rounded bg-muted motion-safe:animate-pulse" />
                <div className="h-9 w-56 rounded bg-muted sm:h-10 motion-safe:animate-pulse" />
                <div className="h-5 w-44 rounded bg-muted motion-safe:animate-pulse" />
              </div>
              <div className="h-11 w-28 rounded-md bg-muted motion-safe:animate-pulse" />
            </div>
            <div className="notebook-panel flex min-h-14 flex-wrap items-center justify-between gap-x-6 gap-y-4">
              <div className="h-3 min-w-0 flex-[1_1_20rem] rounded-full bg-muted motion-safe:animate-pulse" />
              <div className="flex shrink-0 items-center gap-3">
                <div className="h-8 w-20 rounded-md bg-muted motion-safe:animate-pulse" />
                <div className="h-8 w-20 rounded-md bg-muted motion-safe:animate-pulse" />
              </div>
            </div>
          </div>
          <Card className="border-border/50 bg-card/80 backdrop-blur-sm">
            <CardContent className="space-y-6 py-12">
              <div className="mx-auto h-14 w-48 rounded-lg bg-muted motion-safe:animate-pulse" />
              <div className="mx-auto h-12 w-full max-w-md rounded-lg bg-muted motion-safe:animate-pulse" />
              <div className="mx-auto h-11 w-32 rounded-md bg-muted motion-safe:animate-pulse" />
            </CardContent>
          </Card>
        </div>
      </main>
    </>
  )
}
