"use client"

import { useI18n } from "@/lib/i18n"
import { difficultyRanges, type Difficulty } from "@/lib/japanese/numbers"

interface DifficultySelectorProps {
  difficulty: Difficulty
  onDifficultyChange: (difficulty: Difficulty) => void
}

const difficulties: Difficulty[] = ["easy", "medium", "hard", "expert"]
export function DifficultySelector({ difficulty, onDifficultyChange }: DifficultySelectorProps) {
  const { t } = useI18n()

  return (
    <div
      role="group"
      aria-label={t("selectDifficulty")}
      className="grid grid-cols-2 gap-2"
    >
      {difficulties.map((d) => (
        <button
          key={d}
          type="button"
          onClick={() => onDifficultyChange(d)}
          aria-pressed={difficulty === d}
          className={`min-h-11 rounded-xl border px-3 py-2 text-center text-sm font-medium transition-colors ${
            difficulty === d
              ? "bg-primary text-primary-foreground border-primary"
              : "bg-secondary border-border hover:border-primary/30 text-muted-foreground hover:text-foreground"
          }`}
        >
          {t(d)} <span className={difficulty === d ? undefined : "text-muted-foreground"}>({difficultyRanges[d].label})</span>
        </button>
      ))}
    </div>
  )
}
