"use client"

import { useI18n } from "@/lib/i18n"
import { difficultyRanges, type Difficulty } from "@/lib/japanese/numbers"
import { RadioOptionGroup } from "@/components/ui/radio-option-group"

interface DifficultySelectorProps {
  difficulty: Difficulty
  onDifficultyChange: (difficulty: Difficulty) => void
}

const difficulties: Difficulty[] = ["easy", "medium", "hard", "expert"]
export function DifficultySelector({ difficulty, onDifficultyChange }: DifficultySelectorProps) {
  const { t } = useI18n()

  return (
    <RadioOptionGroup
      value={difficulty}
      onValueChange={onDifficultyChange}
      ariaLabel={t("selectDifficulty")}
      className="grid grid-cols-2 gap-2"
      options={difficulties.map((d) => ({
        value: d,
        content: (
          <>
            {t(d)} <span className="opacity-70">({difficultyRanges[d].label})</span>
          </>
        ),
      }))}
      optionClassName={(_option, selected) =>
        `min-h-11 rounded-xl border px-3 py-2 text-center text-sm font-medium transition-colors ${
          selected
            ? "bg-primary text-primary-foreground border-primary"
            : "bg-secondary border-border hover:border-primary/30 text-muted-foreground hover:text-foreground"
        }`
      }
    />
  )
}
