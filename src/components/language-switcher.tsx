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
  const { t } = useI18n()
  const mounted = useHydrated()

  if (!mounted) {
    
    return (
      <div
        className={cn(
          "lang-switch flex flex-wrap items-center gap-1 p-1 rounded-full bg-secondary/50 border border-border/50",
          className,
        )}
      >
        {languages.map(({ code, label }) => (
          <div
            key={code}
            className="min-h-11 px-3 py-1.5 rounded-full text-sm font-medium text-muted-foreground"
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
      className={cn(
        "lang-switch flex flex-wrap items-center gap-1 p-1 rounded-full bg-secondary/50 border border-border/50 cursor-pointer",
        className,
      )}
      options={languages.map(({ code, label, nameKey }) => ({
        value: code,
        ariaLabel: t(nameKey),
        content: <span>{label}</span>,
      }))}
      optionClassName={(_option, selected) =>
        cn(
          "min-h-11 px-3 py-1.5 rounded-full text-sm font-medium transition-all duration-200 cursor-pointer",
          selected
            ? "bg-primary text-primary-foreground shadow-lg"
            : "text-muted-foreground hover:text-foreground hover:bg-secondary/80",
        )
      }
    />
  )
}
