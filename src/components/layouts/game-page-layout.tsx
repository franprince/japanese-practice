"use client"

import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { SiteHeader } from "@/components/layouts/site-header"
import { useI18n, useLanguage } from "@/lib/i18n"
import type { GamePageLayoutProps } from "@/types/ui"

export function GamePageLayout({ title, kicker, subtitle, children, controls, topbarContent, stats, footer, settingsTrigger, progress, configuration }: GamePageLayoutProps) {
  const { t } = useI18n()
  const { language } = useLanguage()
  return <>
  <SiteHeader label={t("home")} start={<Button asChild variant="ghost" className="min-h-11 shrink-0 gap-1.5 px-1.5 text-sm font-bold sm:gap-2 sm:px-2"><Link href="/"><ArrowLeft className="size-4 sm:size-[18px]" aria-hidden="true" />{t("home")}</Link></Button>} />
  <main className="flex-1 px-4 pb-8 pt-2.5 sm:pb-12 sm:pt-4">
    <div className="mx-auto w-full max-w-[60rem]">
      <header className="mb-2.5 space-y-2.5 sm:mb-4 sm:space-y-3">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              {kicker && language !== "ja" && <p lang="ja" className="hidden font-hand text-sm leading-none text-primary sm:block">{kicker}</p>}
              <h1 className="font-hand text-[22px] font-bold leading-tight tracking-[-0.02em] sm:text-3xl">{title}</h1>
            </div>
            {settingsTrigger}
          </div>
          {(configuration || subtitle) && <p className={configuration ? "config-tag text-xs leading-snug text-muted-foreground sm:text-sm" : "text-xs leading-snug text-muted-foreground sm:text-sm"}>{configuration || subtitle}</p>}
        </div>
        {(controls || topbarContent) && <div className="flex flex-wrap gap-2.5">{topbarContent || controls}</div>}
        {(progress || stats) && <div className="notebook-panel flex flex-col gap-1.5 md:flex-row md:items-center md:justify-between md:gap-5">
          {progress && <div className="min-w-0 flex-1">{progress}</div>}
          {stats && <div className={progress ? "shrink-0 border-t border-border/40 pt-1.5 md:border-t-0 md:border-l md:pl-5 md:pt-0" : "shrink-0"}>{stats}</div>}
        </div>}
      </header>
      <div className="space-y-3 sm:space-y-4">{children}</div>
      {footer && <div className="mt-5 border-t pt-4">{footer}</div>}
    </div>
  </main>
  </>
}
