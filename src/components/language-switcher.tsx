"use client"

import { useHydrated } from "@/hooks/use-hydrated"
import { cn } from "@/lib/core"
import { useLanguage } from "@/lib/i18n"
import type { Language } from "@/lib/i18n"

const languages: { code: Language; label: string }[] = [
  { code: "en", label: "EN" },
  { code: "ja", label: "JA" },
  { code: "es", label: "ES" },
]

interface LanguageSwitcherProps {
  className?: string
}

export function LanguageSwitcher({ className }: LanguageSwitcherProps) {
  const { language, setLanguage } = useLanguage()
  const mounted = useHydrated()

  if (!mounted) {
    
    return (
      <div
        className={cn(
          "lang-switch flex flex-nowrap items-center gap-0.5 p-0.5 sm:gap-1 sm:p-1 rounded-full bg-secondary/50 border border-border/50",
          className,
        )}
      >
        {languages.map(({ code, label }) => (
          <div
            key={code}
            className="flex min-h-11 items-center justify-center px-2 py-1 sm:px-3 sm:py-1.5 rounded-full text-xs sm:text-sm font-medium text-muted-foreground"
          >
            <span>{label}</span>
          </div>
        ))}
      </div>
    )
  }

  return (
    <div
      className={cn(
        "lang-switch flex flex-nowrap items-center gap-0.5 p-0.5 sm:gap-1 sm:p-1 rounded-full bg-secondary/50 border border-border/50 cursor-pointer",
        className,
      )}
    >
      {languages.map(({ code, label }) => (
          <button
            key={code}
            onClick={() => setLanguage(code)}
            aria-pressed={language === code}
            className={cn(
            "min-h-11 px-2 py-1 sm:px-3 sm:py-1.5 rounded-full text-xs sm:text-sm font-medium transition-all duration-200 cursor-pointer",
            language === code
              ? "bg-primary text-primary-foreground shadow-lg"
              : "text-muted-foreground hover:text-foreground hover:bg-secondary/80",
          )}
        >
          <span>{label}</span>
        </button>
      ))}
    </div>
  )
}
