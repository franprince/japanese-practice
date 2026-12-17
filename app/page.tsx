"use client"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowRight } from "lucide-react"
import { SiteHeader } from "@/components/layouts/site-header"
import { GameSelectorCard } from "@/components/game-selector-card"
import { Button } from "@/components/ui/button"
import { useI18n, useLanguage } from "@/lib/i18n"
import { useStoredPreference } from "@/hooks/use-stored-preference"
import { useHydrated } from "@/hooks/use-hydrated"
import { GAMES } from "@/lib/core"
const examples: Record<string, [string, string]> = { romaji: ["ねこ", "neko"], numbers: ["24", "二十四"], kanji: ["水", "みず"], dates: ["月曜日", "getsuyoubi"] }
const heroRow = ["毎", "日", "練", "習"]
const isLastPractice = (value: string | null): value is string => value !== null && ["", "words", "numbers", "kanji", "dates"].includes(value)

/** Renders the headline with its last word in red ink, e.g. "A little Japanese, every <day>." */
function Headline({ text }: { text: string }) {
  const match = text.match(/^(.*\s)(\S+?)([.。!！]?)$/u)
  if (!match) return <>{text}</>
  return <>{match[1]}<span className="text-primary">{match[2]}</span>{match[3]}</>
}

export default function HomePage() {
  const { t } = useI18n()
  const { language } = useLanguage()
  const router = useRouter()
  const hydrated = useHydrated()
  const [last] = useStoredPreference("practice-last", "", isLastPractice)
  const startBeginner = () => { router.push("/words?preset=beginner") }
  const previous = hydrated ? GAMES.find(game => game.href === `/${last}`) : undefined
  return <>
    <SiteHeader start={<Link href="/" className="flex items-stretch border border-border bg-card no-underline">
      <span lang="ja" className="flex items-center border-r border-border px-3.5 py-1.5 font-hand text-[22px] font-semibold tracking-[0.06em]">日本語 練習</span>
      <span className="hidden flex-col justify-center px-3 py-1 text-[11px] leading-[1.3] text-muted-foreground sm:flex"><span>Nihongo Renshū</span><span>{t("brand.subtitle")}</span></span>
    </Link>} />
    <main id="main-content" tabIndex={-1} className="flex-1 px-4 sm:px-6">
      <div className="mx-auto max-w-[75rem]">
        <section className="flex flex-wrap items-center justify-between gap-4 pb-4 pt-4 sm:gap-6 sm:pb-5 sm:pt-6">
          <div className="min-w-0 flex-[1_1_28rem]">
            <p className="mb-1.5 inline-flex items-center gap-2 text-xs font-bold text-primary sm:text-sm">
              <span lang="ja" className="font-hand text-sm font-normal sm:text-base">今日の練習</span>
              {language !== "ja" && <><span aria-hidden="true">—</span>{t("practice.todayLabel")}</>}
            </p>
            <h1 className="max-w-[16em] text-balance font-hand text-[clamp(1.85rem,4vw,2.75rem)] font-[700] leading-[1.1] tracking-[-0.025em]"><Headline text={t("practice.homeHeadline")} /></h1>
            <p className="mt-2 max-w-[500px] text-sm text-muted-foreground sm:text-[15px]">{t("practice.homeTagline")}</p>
          </div>
          <div aria-hidden="true" className="relative mr-3 hidden pb-2 pr-3 sm:flex">
            <div className="flex bg-card">{heroRow.map(ch => <span key={ch} lang="ja" className="genko-cell -ml-[1.5px] flex size-14 items-center justify-center font-hand text-[28px] font-semibold first:ml-0">{ch}</span>)}</div>
            <span lang="ja" className="hanko absolute -bottom-1 -right-1 size-12 border-2 text-[10px] shadow-[inset_0_0_0_2px_var(--card),inset_0_0_0_3.5px_var(--primary)]">よく<br />できた</span>
          </div>
        </section>

        {!hydrated ? (
          <section
            aria-busy="true"
            aria-label={t("loading")}
            data-testid="home-action-skeleton"
            className="ink-card flex min-h-[8.75rem] flex-col justify-between gap-3.5 px-4 py-3.5 sm:min-h-[4.75rem] sm:flex-row sm:items-center sm:px-5 sm:py-3.5"
          >
            <span role="status" className="sr-only">{t("loading")}</span>
            <div aria-hidden="true" className="flex min-w-0 items-center gap-3.5">
              <span className="genko-cell flex size-11 shrink-0 items-center justify-center bg-muted/40 motion-safe:animate-pulse" />
              <div className="min-w-0 space-y-1.5">
                <div className="h-4 w-44 rounded bg-muted motion-safe:animate-pulse sm:h-5 sm:w-52" />
                <div className="h-3.5 w-60 max-w-full rounded bg-muted/70 motion-safe:animate-pulse sm:h-4 sm:w-72" />
              </div>
            </div>
            <div aria-hidden="true" className="h-10 w-full shrink-0 rounded-md bg-muted motion-safe:animate-pulse sm:w-44" />
          </section>
        ) : previous ? (
          <section aria-labelledby="again-h" className="ink-card flex min-h-[8.75rem] flex-col justify-between gap-3.5 px-4 py-3.5 sm:min-h-[4.75rem] sm:flex-row sm:items-center sm:px-5 sm:py-3.5">
            <div className="flex min-w-0 items-center gap-3.5">
              <span lang="ja" aria-hidden="true" className="genko-cell flex size-11 shrink-0 items-center justify-center font-hand text-2xl font-semibold">{previous.icon}</span>
              <div className="min-w-0">
                <h2 id="again-h" className="text-sm font-bold leading-snug sm:text-base">{t("practice.again")} · {t(previous.titleKey)}</h2>
                <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">{t("practice.againBody")}</p>
              </div>
            </div>
            <Button asChild className="ink-button h-auto min-h-10 shrink-0 gap-2 px-5 py-2 text-sm font-bold">
              <Link href={`${previous.href}?again=1`}>
                {t("practice.again")}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </section>
        ) : (
          <section aria-labelledby="kana-h" className="ink-card flex min-h-[8.75rem] flex-col justify-between gap-3.5 px-4 py-3.5 sm:min-h-[4.75rem] sm:flex-row sm:items-center sm:px-5 sm:py-3.5">
            <div className="flex min-w-0 items-center gap-3.5">
              <span lang="ja" aria-hidden="true" className="genko-cell flex size-11 shrink-0 items-center justify-center font-hand text-2xl font-semibold">あ</span>
              <div className="min-w-0">
                <h2 id="kana-h" className="text-sm font-bold leading-snug sm:text-base">{t("practice.beginner")}</h2>
                <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">{t("practice.beginnerBody")}</p>
              </div>
            </div>
            <Button onClick={startBeginner} className="ink-button h-auto min-h-10 shrink-0 gap-2 whitespace-normal px-5 py-2 text-sm font-bold">
              {t("practice.startBeginner")}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          </section>
        )}

        <section className="pb-14 pt-6 sm:pt-7" aria-labelledby="choose-heading">
          <div className="mb-4 flex flex-col justify-between gap-2 border-b border-border pb-2.5 sm:flex-row sm:items-baseline">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 id="choose-heading" className="font-hand text-xl font-bold leading-tight sm:text-2xl">{t("practice.choose")}</h2>
              {language !== "ja" && <span lang="ja" aria-hidden="true" className="font-hand text-sm text-muted-foreground">練習を選ぶ</span>}
            </div>
            {previous && (
              <Link href="/words?preset=beginner" className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground transition-colors hover:text-primary sm:text-sm">
                <span>{t("practice.beginner")}</span>
                <span className="inline-flex items-center gap-1 font-semibold text-primary">
                  {t("practice.startBeginner")}
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </span>
              </Link>
            )}
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">{GAMES.map((game, i) => <GameSelectorCard key={game.id} index={i + 1} title={t(game.titleKey)} description={t(game.descriptionKey)} href={game.href} icon={game.icon} examplePromptLang={game.id === "numbers" ? undefined : "ja"} exampleAnswerLang={game.id === "kanji" || game.id === "numbers" ? "ja" : undefined} examplePrompt={examples[game.id]?.[0] ?? ""} exampleAnswer={examples[game.id]?.[1] ?? ""} />)}</div>
        </section>

        <section className="pb-20" aria-labelledby="tools-heading">
          <div className="mb-5 flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-border pb-2.5">
            <h2 id="tools-heading" className="font-hand text-xl font-bold leading-tight sm:text-2xl">{t("practice.tools")}</h2>
            {language !== "ja" && <span lang="ja" aria-hidden="true" className="font-hand text-sm text-muted-foreground">道具</span>}
          </div>
          <Link href="/analyzer" className="ink-card group flex flex-wrap items-center gap-6 px-6 py-5 transition-transform hover:-translate-y-0.5">
            <span lang="ja" aria-hidden="true" className="reader-mark flex shrink-0 items-end gap-1 font-hand text-[40px] font-semibold leading-none"><ruby>読<rt>よ</rt></ruby>む</span>
            <span className="flex min-w-0 flex-[1_1_22rem] flex-col gap-1">
              <span className="font-hand text-xl font-semibold">{t("tools.reader.title")}</span>
              <span className="text-sm text-muted-foreground">{t("tools.reader.description")}</span>
            </span>
            <span className="inline-flex items-center gap-2 text-sm font-bold text-primary">{t("tools.reader.open")}<ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" /></span>
          </Link>
        </section>
      </div>
    </main>
  </>
}
