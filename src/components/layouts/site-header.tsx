"use client"
import { memo, useCallback, useEffect, useRef, useState, type ReactNode } from "react"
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

const SCROLL_EPSILON = 1

/** Full-width top bar shared by the home page and every practice page. */
export const SiteHeader = memo(function SiteHeader({ start, showModules = false, label, className }: { start?: ReactNode; showModules?: boolean; label?: string; className?: string }) {
  const pathname = usePathname()
  const { lang, t } = useI18n()
  const navRef = useRef<HTMLElement | null>(null)
  const activeLinkRef = useRef<HTMLAnchorElement | null>(null)
  const [scrollFade, setScrollFade] = useState({ left: false, right: false })

  const updateScrollFade = useCallback(() => {
    const nav = navRef.current
    if (!nav) return
    const maxScrollLeft = nav.scrollWidth - nav.clientWidth
    const hasOverflow = maxScrollLeft > SCROLL_EPSILON
    const nextLeft = hasOverflow && nav.scrollLeft > SCROLL_EPSILON
    const nextRight = hasOverflow && nav.scrollLeft < maxScrollLeft - SCROLL_EPSILON
    setScrollFade(prev => (prev.left === nextLeft && prev.right === nextRight ? prev : { left: nextLeft, right: nextRight }))
  }, [])

  useEffect(() => {
    if (!showModules) return
    const nav = navRef.current
    if (!nav) return

    let cancelled = false
    const frameId = requestAnimationFrame(() => {
      if (!cancelled) updateScrollFade()
    })

    nav.addEventListener("scroll", updateScrollFade, { passive: true })
    window.addEventListener("resize", updateScrollFade)

    let resizeObserver: ResizeObserver | undefined
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(updateScrollFade)
      resizeObserver.observe(nav)
    }

    if (typeof document !== "undefined" && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!cancelled) updateScrollFade()
      })
    }

    return () => {
      cancelled = true
      cancelAnimationFrame(frameId)
      nav.removeEventListener("scroll", updateScrollFade)
      window.removeEventListener("resize", updateScrollFade)
      resizeObserver?.disconnect()
    }
  }, [showModules, lang, pathname, updateScrollFade])

  useEffect(() => {
    if (!showModules) return
    const nav = navRef.current
    const activeLink = activeLinkRef.current
    if (!nav || !activeLink || nav.scrollWidth <= nav.clientWidth + SCROLL_EPSILON) return

    if (typeof nav.scrollTo === "function") {
      const prefersReducedMotion =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      const navRect = nav.getBoundingClientRect()
      const linkRect = activeLink.getBoundingClientRect()
      nav.scrollTo({
        left: nav.scrollLeft + linkRect.left - navRect.left - (nav.clientWidth - linkRect.width) / 2,
        behavior: prefersReducedMotion ? "auto" : "smooth",
      })
    }

    const frameId = requestAnimationFrame(updateScrollFade)
    return () => cancelAnimationFrame(frameId)
  }, [showModules, pathname, lang, updateScrollFade])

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
      <div className="relative order-3 w-full min-w-0 border-t border-border/60 lg:order-2 lg:w-auto lg:flex-1 lg:border-t-0">
        <nav
          ref={navRef}
          aria-label={label ?? t("nav.modules")}
          className="flex w-full min-w-0 items-center justify-between gap-2.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:justify-start sm:gap-5"
        >
          {MODULE_LINKS.map(item => {
            const isActive = pathname === item.href || Boolean(pathname?.startsWith(`${item.href}/`))
            return <Link
              key={item.href}
              ref={isActive ? activeLinkRef : undefined}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center whitespace-nowrap border-b-2 px-0.5 text-[0.8125rem] transition-colors sm:text-sm lg:h-16",
                isActive
                  ? "border-primary font-semibold text-foreground"
                  : "border-transparent font-medium text-muted-foreground hover:text-foreground",
              )}
            >
              {t(item.labelKey)}
            </Link>
          })}
        </nav>
        {scrollFade.left && (
          <div
            aria-hidden="true"
            data-scroll-fade="left"
            className="pointer-events-none absolute inset-y-0 left-0 w-6 bg-gradient-to-r from-card via-card/80 to-transparent"
          />
        )}
        {scrollFade.right && (
          <div
            aria-hidden="true"
            data-scroll-fade="right"
            className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-card via-card/80 to-transparent"
          />
        )}
      </div>
      <div className="order-2 flex max-w-full flex-wrap items-center gap-2 lg:order-3 lg:shrink-0">
        <ThemeSwitcher />
        <LanguageSwitcher />
      </div>
    </div>
  </header>
})
