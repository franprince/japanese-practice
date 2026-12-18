"use client"

import { useHydrated } from "@/hooks/use-hydrated"
import { cn } from "@/lib/core"
import { useI18n, useLanguage } from "@/lib/i18n"
import type { Language, TranslationKey } from "@/lib/i18n"
import { RadioOptionGroup } from "@/components/ui/radio-option-group"

const languages: { code: Language; label: string; nameKey: TranslationKey }[] = [
  { code: "en", label: "EN", nameKey: "languages.en" },
  { code: "ja", label: "JA", nameKey: "languages.ja" },
  { code: "es", label: "ES", nameKey: "languages.es" },
]

interface LanguageSwitcherProps {
  className?: string
}

export function LanguageSwitcher({ className }: LanguageSwitcherProps) {
  const { language, setLanguage } = useLanguage()
  const { t, isLoading } = useI18n()
  const mounted = useHydrated()

  if (!mounted) {

    return (
      <div
        className={cn(
          "lang-switch flex flex-nowrap items-center gap-0.5 p-0.5 sm:gap-1 sm:p-1 rounded-full bg-secondary/50 border border-border",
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
    <RadioOptionGroup
      value={language}
      onValueChange={setLanguage}
      ariaLabel={t("a11y.language")}
      ariaBusy={isLoading}
      className={cn(
        "lang-switch flex flex-nowrap items-center gap-0.5 p-0.5 sm:gap-1 sm:p-1 rounded-full bg-secondary/50 border border-border cursor-pointer",
        className,
      )}
      options={languages.map(({ code, label, nameKey }) => ({
        value: code,
        ariaLabel: `${label} (${t(nameKey)})`,
        content: <span>{label}</span>,
      }))}
      optionClassName={(_option, selected) =>
        cn(
          "min-h-11 px-3 py-1.5 rounded-full text-sm font-medium transition-all duration-200 cursor-pointer",
          selected
            ? cn("bg-primary text-primary-foreground shadow-lg", isLoading && "opacity-80")
            : "text-muted-foreground hover:text-foreground hover:bg-secondary/80",
        )
      }
    />
  )
}
