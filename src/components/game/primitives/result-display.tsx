"use client"

import { useEffect } from "react"
import type React from "react"
import { Check, X } from "lucide-react"
import { cn } from "@/lib/core"
import type { Language, TranslationKey } from "@/lib/i18n"
import { LangText } from "@/components/ui/lang-text"
import { useAnnounce } from "@/components/ui/live-region"
import { SpeakButton } from "@/components/ui/speak-button"

interface ResultDisplayProps {
    isCorrect: boolean
    expectedAnswer: string
    expectedAnswerLang?: Language
    userAnswer: string
    userAnswerLang?: Language
    romaji?: string
    romajiLang?: Language
    additionalInfo?: React.ReactNode
    actions?: React.ReactNode
    speechText?: string
    t: (key: TranslationKey) => string
    className?: string
}


export function ResultDisplay({
    isCorrect,
    expectedAnswer,
    expectedAnswerLang,
    userAnswer,
    userAnswerLang,
    romaji,
    romajiLang,
    additionalInfo,
    actions,
    speechText,
    t,
    className,
}: ResultDisplayProps) {
    const announce = useAnnounce()
    const statusLabel = isCorrect ? t("correct") : t("incorrect")
    const correctAnswerLabel = t("correctAnswer")

    useEffect(() => {
        const segments = [
            `${statusLabel} ${correctAnswerLabel}: `,
            expectedAnswerLang ? { text: expectedAnswer, lang: expectedAnswerLang } : expectedAnswer,
            ...(romaji
                ? [" (", romajiLang ? { text: romaji, lang: romajiLang } : romaji, ")"]
                : []),
        ]
        announce(segments)
    }, [announce, statusLabel, correctAnswerLabel, expectedAnswer, expectedAnswerLang, romaji, romajiLang])

    const hasAdditionalInfo = Boolean(additionalInfo)
    const hasActions = Boolean(actions)
    const hasSpeech = Boolean(speechText)

    return (
        <div
            className={cn(
                "result-sheet p-4 rounded-xl border transition-all",
                isCorrect ? "bg-success/10 border-success/30" : "bg-destructive/10 border-destructive/30",
                className
            )}
        >
            <div className="space-y-3">
                {}
                <div className="flex items-center gap-2">
                    {isCorrect && <span lang="ja" aria-hidden="true" className="hanko notebook-only mr-2 size-14 shrink-0 text-2xl">正</span>}
                    {isCorrect ? (
                        <Check className="w-5 h-5 text-success" />
                    ) : (
                        <X className="w-5 h-5 text-destructive" />
                    )}
                    <span className={cn("font-medium", isCorrect ? "text-success" : "text-destructive")}>
                        {isCorrect ? t("correct") : t("incorrect")}
                    </span>
                </div>

                {}
                <div className="space-y-2 text-sm">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                        <span className="text-muted-foreground">{t("correctAnswer")}:</span>
                        <div className="min-w-0 break-words text-right [overflow-wrap:anywhere]">
                            <p lang={expectedAnswerLang} className="font-hand text-lg font-bold text-foreground">{expectedAnswer}</p>
                            {romaji && (
                                <p className="text-xs text-muted-foreground">
                                    <LangText lang={romajiLang}>{romaji}</LangText>
                                </p>
                            )}
                        </div>
                    </div>

                    <div className="flex flex-wrap items-start justify-between gap-2">
                        <span className="text-muted-foreground">{t("yourAnswer")}:</span>
                        <span
                            lang={userAnswer && userAnswer !== "—" ? userAnswerLang : undefined}
                            className={cn("result-user min-w-0 break-all font-hand text-lg font-bold", isCorrect ? "text-success" : "text-destructive")}
                            data-correct={isCorrect}
                        >
                            {userAnswer || "—"}
                        </span>
                    </div>
                </div>

                {}
                {hasAdditionalInfo && !hasActions && hasSpeech ? (
                    <div className="pt-2 border-t border-border/50 flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">{additionalInfo}</div>
                        <SpeakButton text={speechText!} showLabel className="border border-border bg-card/80" />
                    </div>
                ) : (
                    <>
                        {hasAdditionalInfo && <div className="pt-2 border-t border-border/50">{additionalInfo}</div>}
                        {(hasActions || hasSpeech) && (
                            <div
                                className={cn(
                                    "pt-2 border-t border-border/50 flex flex-wrap items-center gap-2",
                                    hasActions ? "justify-between" : "justify-end",
                                )}
                            >
                                {hasActions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
                                {hasSpeech && (
                                    <SpeakButton text={speechText!} showLabel className="border border-border bg-card/80" />
                                )}
                            </div>
                        )}
                    </>
                )}
            </div>
        </div>
    )
}
