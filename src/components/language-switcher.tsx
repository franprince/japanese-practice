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
          "lang-switch flex flex-nowrap items-center",
          className,
        )}
      >
        {languages.map(({ code, label }) => (
          <div
            key={code}
            className="flex items-center justify-center px-2 py-1 sm:px-3 sm:py-1.5 text-muted-foreground"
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
        "lang-switch flex flex-nowrap items-center cursor-pointer",
        className,
      )}
      options={languages.map(({ code, label, nameKey }) => ({
        value: code,
        ariaLabel: t(nameKey),
        content: <span>{label}</span>,
      }))}
      optionClassName={(_option, selected) =>
        cn(
          "px-2 py-1 sm:px-3 sm:py-1.5 transition-colors duration-200 cursor-pointer",
          !selected && "hover:text-foreground hover:bg-secondary/80",
        )
      }
    />
  )
}
