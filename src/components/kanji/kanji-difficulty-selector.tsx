"use client"

import { useI18n } from "@/lib/i18n"
import type { KanjiDifficulty } from "@/lib/japanese/kanji"
import { RadioOptionGroup } from "@/components/ui/radio-option-group"

interface KanjiDifficultySelectorProps {
  difficulty: KanjiDifficulty
  onDifficultyChange: (difficulty: KanjiDifficulty) => void
}

const difficulties: { value: KanjiDifficulty; level: string }[] = [
  { value: "easy", level: "N5" },
  { value: "medium", level: "N5–N3" },
  { value: "hard", level: "N5–N1" },
]

export function KanjiDifficultySelector({ difficulty, onDifficultyChange }: KanjiDifficultySelectorProps) {
  const { t } = useI18n()

  return (
    <RadioOptionGroup
      value={difficulty}
      onValueChange={onDifficultyChange}
      ariaLabel={t("selectDifficulty")}
      className="flex flex-wrap items-center gap-0.5 p-1 rounded-full bg-card/70 border border-border/60"
      options={difficulties.map((d) => ({
        value: d.value,
        content: (
          <>
            {t(d.value)}
            <span className="ml-1 opacity-60">({d.level})</span>
          </>
        ),
      }))}
      optionClassName={(_option, selected) =>
        `min-h-11 rounded-full px-2 md:px-3 py-1 md:py-1.5 text-sm font-medium transition-colors whitespace-nowrap ${
          selected
            ? "bg-primary text-primary-foreground"
            : "text-muted-foreground hover:text-foreground"
        }`
      }
    />
  )
}
