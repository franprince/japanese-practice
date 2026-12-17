"use client"

import type React from "react"

import { Calendar, CalendarDays, CalendarRange } from "lucide-react"
import type { DateMode } from "@/lib/japanese/dates"
import { useI18n, type TranslationKey } from "@/lib/i18n"
import { RadioOptionGroup } from "@/components/ui/radio-option-group"

interface DateModeSelectorProps {
  mode: DateMode
  onModeChange: (mode: DateMode) => void
}

export function DateModeSelector({ mode, onModeChange }: DateModeSelectorProps) {
  const { t } = useI18n()

  const modes: { value: DateMode; labelKey: TranslationKey; icon: React.ReactNode }[] = [
    { value: "week_days", labelKey: "weekDays", icon: <CalendarDays className="w-4 h-4" aria-hidden="true" /> },
    { value: "months", labelKey: "monthsOnly", icon: <Calendar className="w-4 h-4" aria-hidden="true" /> },
    { value: "full", labelKey: "fullDates", icon: <CalendarRange className="w-4 h-4" aria-hidden="true" /> },
  ]

  return (
    <RadioOptionGroup
      value={mode}
      onValueChange={onModeChange}
      ariaLabel={t("modeLabel")}
      className="flex flex-wrap items-center gap-0.5 p-1 rounded-full bg-card/70 border border-border/60"
      options={modes.map(({ value, labelKey, icon }) => ({
        value,
        content: (
          <>
            {icon}
            <span>{t(labelKey)}</span>
          </>
        ),
      }))}
      optionClassName={(_option, selected) =>
        `min-h-11 flex items-center gap-1 px-2 md:px-3 py-1 md:py-1.5 rounded-full text-sm font-medium transition-all whitespace-nowrap ${
          selected
            ? "bg-primary text-primary-foreground"
            : "text-muted-foreground hover:text-foreground"
        }`
      }
    />
  )
}
