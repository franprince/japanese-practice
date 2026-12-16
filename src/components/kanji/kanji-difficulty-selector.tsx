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
      className="grid grid-cols-1 gap-2 sm:grid-cols-3"
      options={difficulties.map((d) => ({
        value: d.value,
        content: (
          <>
            {t(d.value)}
            <span className="ml-1 opacity-70">({d.level})</span>
          </>
        ),
      }))}
      optionClassName={(_option, selected) =>
        `min-h-11 rounded-xl border px-3 py-2 text-sm font-medium transition-colors ${
          selected
            ? "bg-primary text-primary-foreground border-primary"
            : "bg-secondary border-border hover:border-primary/30 text-muted-foreground hover:text-foreground"
        }`
      }
    />
  )
}
