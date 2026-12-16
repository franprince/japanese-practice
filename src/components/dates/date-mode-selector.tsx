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
      className="grid grid-cols-1 gap-2 sm:grid-cols-3"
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
        `min-h-11 flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition-colors ${
          selected
            ? "bg-primary text-primary-foreground border-primary"
            : "bg-secondary border-border hover:border-primary/30 text-muted-foreground hover:text-foreground"
        }`
      }
    />
  )
}
