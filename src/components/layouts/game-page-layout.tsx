"use client"

import { SiteHeader } from "@/components/layouts/site-header"
import { useLanguage } from "@/lib/i18n"
import type { GamePageLayoutProps } from "@/types/ui"

export function GamePageLayout({ title, kicker, subtitle, children, controls, topbarContent, stats, footer, settingsTrigger, progress, configuration }: GamePageLayoutProps) {
  const { language } = useLanguage()
  return <>
  <SiteHeader showModules />
  <main className="flex-1 px-4 pb-16 pt-8 sm:pt-10">
    <div className="mx-auto w-full max-w-[60rem]">
      <header className="mb-5 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            {kicker && language !== "ja" && <p lang="ja" className="font-hand text-lg text-primary">{kicker}</p>}
            <h1 className="font-hand text-3xl font-semibold leading-tight tracking-[-0.02em] sm:text-[40px]">{title}</h1>
            {configuration && <p className="config-tag mt-2.5 text-sm leading-relaxed text-muted-foreground">{configuration}</p>}
            {subtitle && <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{subtitle}</p>}
          </div>
          {settingsTrigger}
        </div>
        {(controls || topbarContent) && <div className="flex flex-wrap gap-3">{topbarContent || controls}</div>}
        {(progress || stats) && <div className="notebook-panel flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
          {progress && <div className="min-w-0 flex-[1_1_20rem]">{progress}</div>}
          {stats && <div className="shrink-0">{stats}</div>}
        </div>}
      </header>
      <div className="space-y-5">{children}</div>
      {footer && <div className="mt-6 border-t pt-4">{footer}</div>}
    </div>
  </main>
  </>
}
