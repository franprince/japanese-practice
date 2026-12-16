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
          "lang-switch flex flex-wrap items-center",
          className,
        )}
      >
        {languages.map(({ code, label }) => (
          <div
            key={code}
            className="px-3 py-1.5 text-muted-foreground"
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
        "lang-switch flex flex-wrap items-center cursor-pointer",
        className,
      )}
    >
      {languages.map(({ code, label }) => (
          <button
            key={code}
            onClick={() => setLanguage(code)}
            aria-pressed={language === code}
            className={cn(
            "px-3 py-1.5 transition-colors duration-200 cursor-pointer",
            language !== code && "hover:text-foreground hover:bg-secondary/80",
          )}
        >
          <span>{label}</span>
        </button>
      ))}
    </div>
  )
}
