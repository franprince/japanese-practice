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
}

export function ModeSection({ mode, gameType, onModeChange, onGameTypeChange }: ModeSectionProps) {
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
    <section className="space-y-4">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-medium">{t("practice.subject")}</h3>
      </div>
      <RadioOptionGroup
        value={mode}
        onValueChange={onModeChange}
        ariaLabel={t("practice.subject")}
        className="grid grid-cols-2 gap-3"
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
            "group flex min-h-11 items-center justify-center gap-2 p-3 rounded-xl border transition-colors duration-300",
            selected ? "bg-primary text-primary-foreground border-primary" : "bg-secondary border-border hover:border-primary/30 text-muted-foreground hover:text-foreground"
          )
        }
      />
    </section>

    <section className="space-y-4">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-medium">{t("practice.format")}</h3>
      </div>
      <RadioOptionGroup
        value={gameType}
        onValueChange={onGameTypeChange}
        ariaLabel={t("practice.format")}
        className="grid grid-cols-1 gap-3"
        options={gameTypes.map((gt) => ({
          value: gt.value,
          content: (
            <>
              <div className={cn("p-2 rounded-xl transition-colors", gameType === gt.value ? "bg-accent-foreground/10" : "bg-secondary")}>
                <gt.icon className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-medium mb-0.5">{gt.label}</p>
                <p className={cn(RADIO_OPTION_SUBLABEL_CLASS, "text-xs font-normal leading-tight")}>{gt.description}</p>
              </div>
            </>
          ),
        }))}
        optionClassName={(_option, selected) =>
          cn(
            "flex min-h-11 items-center gap-4 p-3 rounded-xl border transition-colors duration-300 text-left",
            selected ? "bg-accent text-accent-foreground border-accent" : "bg-secondary border-border hover:border-accent/30 text-muted-foreground hover:text-foreground"
          )
        }
      />
    </section>
  </>
}
