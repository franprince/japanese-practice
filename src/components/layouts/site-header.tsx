"use client"
import type { ReactNode } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { LanguageSwitcher } from "@/components/language-switcher"
import { ThemeSwitcher } from "@/components/theme-switcher"
import { Button } from "@/components/ui/button"
import { cn, GAMES } from "@/lib/core"
import { useI18n } from "@/lib/i18n"
import type { TranslationKey } from "@/lib/i18n/translations"

const MODULE_LINKS: { href: string; labelKey: TranslationKey }[] = [
  ...GAMES.map(game => ({ href: game.href, labelKey: game.navLabelKey })),
  { href: "/analyzer", labelKey: "nav.analyzer" },
]

/** Full-width top bar shared by the home page and every practice page. */
export function SiteHeader({ start, showModules = false, label, className }: { start?: ReactNode; showModules?: boolean; label?: string; className?: string }) {
  const pathname = usePathname()
  const { t } = useI18n()

  if (!showModules) {
    return <header className={cn("site-header border-b border-border bg-card px-3 sm:px-6", className)}>
      <nav aria-label={label} className="mx-auto flex max-w-[75rem] flex-wrap items-center justify-between gap-3 py-3 sm:py-4">
        {start}
        <div className="flex flex-wrap items-center gap-2.5"><ThemeSwitcher /><LanguageSwitcher /></div>
      </nav>
    </header>
  }

  return <header className={cn("site-header border-b border-border bg-card px-3 sm:px-6", className)}>
    <div className="mx-auto flex max-w-[75rem] flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2 lg:flex-nowrap lg:py-0">
      <div className="order-1 flex shrink-0 items-center">
        {start ?? <Button asChild variant="ghost" className="min-h-11 gap-2 px-2 font-bold">
          <Link href="/"><ArrowLeft className="size-[18px]" aria-hidden="true" />{t("home")}</Link>
        </Button>}
      </div>
      <div aria-hidden="true" className="order-2 hidden h-5 w-px shrink-0 bg-border lg:block" />
      <nav
        aria-label={label ?? t("nav.modules")}
        className="order-3 flex w-full min-w-0 items-center gap-5 overflow-x-auto border-t border-border/60 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:order-2 lg:w-auto lg:flex-1 lg:border-t-0"
      >
        {MODULE_LINKS.map(item => {
          const isActive = pathname === item.href || Boolean(pathname?.startsWith(`${item.href}/`))
          return <Link
            key={item.href}
            href={item.href}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "inline-flex min-h-11 shrink-0 items-center whitespace-nowrap border-b-2 px-0.5 text-sm transition-colors lg:h-16",
              isActive
                ? "border-primary font-semibold text-foreground"
                : "border-transparent font-medium text-muted-foreground hover:text-foreground",
            )}
          >
            {t(item.labelKey)}
          </Link>
        })}
      </nav>
      <div className="order-2 flex max-w-full flex-wrap items-center gap-2 lg:order-3 lg:shrink-0">
        <ThemeSwitcher />
        <LanguageSwitcher />
      </div>
    </div>
  </header>
}
