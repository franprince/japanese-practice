"use client"

import { useI18n } from "@/lib/i18n"
import type { KanjiDifficulty } from "@/lib/japanese/kanji"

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
    <div
      role="group"
      aria-label={t("selectDifficulty")}
      className="grid grid-cols-1 gap-2 sm:grid-cols-3"
    >
      {difficulties.map((d) => (
        <button
          key={d.value}
          type="button"
          onClick={() => onDifficultyChange(d.value)}
          aria-pressed={difficulty === d.value}
          className={`min-h-11 rounded-xl border px-3 py-2 text-sm font-medium transition-colors ${
            difficulty === d.value
              ? "bg-primary text-primary-foreground border-primary"
              : "bg-secondary border-border hover:border-primary/30 text-muted-foreground hover:text-foreground"
          }`}
        >
          {t(d.value)}
          <span className={difficulty === d.value ? "ml-1" : "ml-1 text-muted-foreground"}>({d.level})</span>
        </button>
      ))}
    </div>
  )
}
