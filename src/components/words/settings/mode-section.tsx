"use client"

import * as React from "react"
import { Dice5, Shuffle, SlidersHorizontal, Type } from "lucide-react"
import { cn } from "@/lib/core"
import { useI18n } from "@/lib/i18n"
import { RADIO_OPTION_SUBLABEL_CLASS, RadioOptionGroup } from "@/components/ui/radio-option-group"
import type { GameMode, WordsGameType } from "@/types/game"

interface ModeSectionProps {
  mode: GameMode
  gameType: WordsGameType
  onModeChange: (mode: GameMode) => void
  onGameTypeChange: (gameType: WordsGameType) => void
  afterSubject?: React.ReactNode
}

export function ModeSection({ mode, gameType, onModeChange, onGameTypeChange, afterSubject }: ModeSectionProps) {
  const { t } = useI18n()
  const gameModes: { value: GameMode; label: string; icon: React.ReactNode }[] = [
    { value: "hiragana", label: t("hiraganaLabel"), icon: "あ" },
    { value: "katakana", label: t("katakanaLabel"), icon: "ア" },
    { value: "both", label: t("bothLabel"), icon: "あア" },
    { value: "custom", label: t("custom"), icon: <SlidersHorizontal className="size-5" aria-hidden="true" /> },
  ]
  const gameTypes: { value: WordsGameType; label: string; icon: typeof Type; description: string }[] = [
    { value: "words", label: t("modeWords"), icon: Type, description: t("games.words.description") || "Vocabulary practice" },
    { value: "characters", label: t("modeCharacters"), icon: Shuffle, description: t("games.characters.description") || "Random characters" },
    { value: "guess", label: t("modeGuess"), icon: Dice5, description: t("games.guess.description") || "Multiple choice" },
  ]

  return <>
    <section className="space-y-3">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-medium">{t("practice.subject")}</h3>
      </div>
      <RadioOptionGroup
        value={mode}
        onValueChange={onModeChange}
        ariaLabel={t("practice.subject")}
        className="grid grid-cols-2 gap-2.5"
        options={gameModes.map((m) => ({
          value: m.value,
          content: (
            <>
              <span lang="ja" aria-hidden="true" className="font-hand text-xl">{m.icon}</span>
              <span className="text-sm font-medium">{m.label}</span>
            </>
          ),
        }))}
        optionClassName={(_option, selected) =>
          cn(
            "group flex min-h-11 items-center justify-center gap-2 px-3 py-2.5 rounded-xl border transition-colors duration-300",
            selected ? "bg-primary text-primary-foreground border-primary" : "bg-secondary border-border hover:border-primary text-muted-foreground hover:text-foreground"
          )
        }
      />
    </section>

    {afterSubject}

    <section className="space-y-3">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-medium">{t("practice.format")}</h3>
      </div>
      <RadioOptionGroup
        value={gameType}
        onValueChange={onGameTypeChange}
        ariaLabel={t("practice.format")}
        className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-2.5"
        options={gameTypes.map((gt) => ({
          value: gt.value,
          content: (
            <>
              <div className={cn("shrink-0 rounded-lg p-1.5 transition-colors sm:p-2", gameType === gt.value ? "bg-accent-foreground/10" : "bg-secondary")}>
                <gt.icon className="size-4 sm:size-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium leading-tight">{gt.label}</p>
                <p className={cn(RADIO_OPTION_SUBLABEL_CLASS, "mt-0.5 text-xs font-normal leading-tight")}>{gt.description}</p>
              </div>
            </>
          ),
        }))}
        optionClassName={(_option, selected) =>
          cn(
            "flex min-h-11 items-center gap-3 rounded-xl border px-3 py-2 text-left transition-colors duration-300 sm:flex-col sm:items-center sm:justify-center sm:gap-2 sm:p-3 sm:text-center",
            selected ? "bg-accent text-accent-foreground border-accent" : "bg-secondary border-border hover:border-accent/30 text-muted-foreground hover:text-foreground"
          )
        }
      />
    </section>
  </>
}
