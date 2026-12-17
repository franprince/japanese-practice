"use client"

import { useEffect, useState } from "react"
import { ErrorStateCard } from "@/components/error-state-card"
import "./globals.css"

type SupportedLang = "en" | "es" | "ja"

const ALLOWED_THEMES = new Set([
  "notebook",
  "daylight",
  "lavender",
  "mint",
  "notebook-dark",
  "notebook-indigo",
  "midnight",
  "sakura",
  "ocean",
  "forest",
  "sunset",
])

const STATIC_COPY: Record<
  SupportedLang,
  {
    pageTitle: string
    brandSubtitle: string
    kicker: string
    title: string
    description: string
    retry: string
    backHome: string
  }
> = {
  en: {
    pageTitle: "Something went wrong | Nihongo Renshū",
    brandSubtitle: "practice notebook",
    kicker: "Something went wrong",
    title: "Something interrupted your practice.",
    description:
      "Your saved progress is safe. Try reloading this screen or return home to pick another exercise.",
    retry: "Try again",
    backHome: "Back to home",
  },
  es: {
    pageTitle: "Algo salió mal | Nihongo Renshū",
    brandSubtitle: "cuaderno de práctica",
    kicker: "Algo salió mal",
    title: "Algo interrumpió tu práctica.",
    description:
      "Tu progreso guardado está seguro. Intenta recargar esta pantalla o vuelve al inicio para elegir otro ejercicio.",
    retry: "Intentar de nuevo",
    backHome: "Volver al inicio",
  },
  ja: {
    pageTitle: "エラー | Nihongo Renshū",
    brandSubtitle: "練習ノート",
    kicker: "エラー",
    title: "練習が中断されました。",
    description:
      "保存された進捗は安全です。この画面を再読み込みするか、ホームに戻って別の練習を選んでください。",
    retry: "もう一度試す",
    backHome: "ホームに戻る",
  },
}

function readSavedPreferences(): { theme: string; lang: SupportedLang } {
  if (typeof window === "undefined") {
    return { theme: "notebook", lang: "en" }
  }

  let theme = "notebook"
  let lang: SupportedLang = "en"

  try {
    const savedTheme = window.localStorage.getItem("theme")
    if (savedTheme && ALLOWED_THEMES.has(savedTheme)) {
      theme = savedTheme
    }
  } catch {
    theme = "notebook"
  }

  try {
    const savedLang = window.localStorage.getItem("kana-words-lang")
    if (savedLang === "en" || savedLang === "es" || savedLang === "ja") {
      lang = savedLang
    }
  } catch {
    lang = "en"
  }

  return { theme, lang }
}

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const [{ theme, lang }] = useState(readSavedPreferences)

  useEffect(() => {
    console.error(error)
  }, [error])

  const copy = STATIC_COPY[lang]

  useEffect(() => {
    document.title = copy.pageTitle
  }, [copy.pageTitle])

  return (
    <html lang={lang} data-theme={theme} suppressHydrationWarning>
      <head>
        <title>{copy.pageTitle}</title>
      </head>
      <body className="flex min-h-screen flex-col bg-background text-foreground antialiased">
        <header className="site-header border-b border-border bg-card px-4 sm:px-6">
          <nav className="mx-auto flex max-w-[75rem] flex-wrap items-center justify-between gap-3 py-3 sm:py-4">
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" className="flex items-stretch border border-border bg-card no-underline">
              <span
                lang="ja"
                className="flex items-center border-r border-border px-3.5 py-1.5 font-hand text-[22px] font-semibold tracking-[0.06em]"
              >
                日本語 練習
              </span>
              <span className="hidden flex-col justify-center px-3 py-1 text-[11px] leading-[1.3] text-muted-foreground sm:flex">
                <span>Nihongo Renshū</span>
                <span>{copy.brandSubtitle}</span>
              </span>
            </a>
          </nav>
        </header>
        <main className="flex flex-1 items-center justify-center px-4 py-12 sm:px-6">
          <ErrorStateCard
            isError
            showHeader={false}
            useNativeHomeLink
            kickerJa="エラー"
            kicker={copy.kicker}
            title={copy.title}
            description={copy.description}
            retryLabel={copy.retry}
            onRetry={reset}
            homeLabel={copy.backHome}
            homeHref="/"
            kanjiGrid={["一", "時", "停", "止"]}
          />
        </main>
      </body>
    </html>
  )
}
