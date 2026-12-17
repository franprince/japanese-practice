"use client"

import { useEffect } from "react"
import type React from "react"
import { Check, X } from "lucide-react"
import { cn } from "@/lib/core"
import type { Language, TranslationKey } from "@/lib/i18n"
import { LangText } from "@/components/ui/lang-text"
import { useAnnounce } from "@/components/ui/live-region"

interface ResultDisplayProps {
    isCorrect: boolean
    expectedAnswer: string
    expectedAnswerLang?: Language
    expectedSubtext?: string
    expectedSubtextLang?: Language
    expectedSubtextBadge?: React.ReactNode
    userAnswer: string
    userAnswerLang?: Language
    userSubtext?: string
    userSubtextLang?: Language
    userSubtextBadge?: React.ReactNode
    romaji?: string
    romajiLang?: Language
    headerMeta?: React.ReactNode
    additionalInfo?: React.ReactNode
    t: (key: TranslationKey) => string
    className?: string
}


export function ResultDisplay({
    isCorrect,
    expectedAnswer,
    expectedAnswerLang,
    expectedSubtext,
    expectedSubtextLang,
    expectedSubtextBadge,
    userAnswer,
    userAnswerLang,
    userSubtext,
    userSubtextLang,
    userSubtextBadge,
    romaji,
    romajiLang,
    headerMeta,
    additionalInfo,
    t,
    className,
}: ResultDisplayProps) {
    const announce = useAnnounce()
    const statusLabel = isCorrect ? t("correct") : t("incorrect")
    const correctAnswerLabel = t("correctAnswer")

    useEffect(() => {
        const details = [
            ...(romaji ? [romajiLang ? { text: romaji, lang: romajiLang } : romaji] : []),
            ...(expectedSubtext ? [expectedSubtextLang ? { text: expectedSubtext, lang: expectedSubtextLang } : expectedSubtext] : []),
        ]
        const segments = [
            `${statusLabel} ${correctAnswerLabel}: `,
            expectedAnswerLang ? { text: expectedAnswer, lang: expectedAnswerLang } : expectedAnswer,
            ...(details.length
                ? [" (", ...details.flatMap((detail, index) => (index ? [", ", detail] : [detail])), ")"]
                : []),
        ]
        announce(segments)
    }, [announce, statusLabel, correctAnswerLabel, expectedAnswer, expectedAnswerLang, romaji, romajiLang, expectedSubtext, expectedSubtextLang])

    return (
        <div
            className={cn(
                "result-sheet p-4 rounded-xl border transition-all",
                isCorrect ? "bg-success/10 border-success/30" : "bg-destructive/10 border-destructive/30",
                className
            )}
        >
            <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        {isCorrect && <span lang="ja" aria-hidden="true" className="hanko notebook-only mr-2 size-14 shrink-0 text-2xl">正</span>}
                        {isCorrect ? (
                            <Check className="w-5 h-5 shrink-0 text-success" />
                        ) : (
                            <X className="w-5 h-5 shrink-0 text-destructive" />
                        )}
                        <span className={cn("font-medium", isCorrect ? "text-success" : "text-destructive")}>
                            {statusLabel}
                        </span>
                    </div>
                    {headerMeta && <div className="flex shrink-0 items-center gap-1.5">{headerMeta}</div>}
                </div>

                <div className="space-y-2 text-sm">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                        <span className="text-muted-foreground">{t("correctAnswer")}:</span>
                        <div className="flex min-w-0 flex-col items-end break-words text-right [overflow-wrap:anywhere]">
                            <p lang={expectedAnswerLang} className="font-hand text-lg font-bold leading-snug text-foreground">{expectedAnswer}</p>
                            {romaji && (
                                <p className="text-xs text-muted-foreground">
                                    <LangText lang={romajiLang}>{romaji}</LangText>
                                </p>
                            )}
                            {expectedSubtext && (
                                <p className="mt-0.5 inline-flex flex-wrap items-center justify-end gap-1.5 text-xs text-muted-foreground">
                                    <LangText lang={expectedSubtextLang}>{expectedSubtext}</LangText>
                                    {expectedSubtextBadge}
                                </p>
                            )}
                        </div>
                    </div>

                    <div className="flex flex-wrap items-start justify-between gap-2">
                        <span className="text-muted-foreground">{t("yourAnswer")}:</span>
                        <div className="flex min-w-0 flex-col items-end break-words text-right [overflow-wrap:anywhere]">
                            <p
                                lang={userAnswer && userAnswer !== "—" ? userAnswerLang : undefined}
                                className={cn("result-user min-w-0 break-all font-hand text-lg font-bold leading-snug", isCorrect ? "text-success" : "text-destructive")}
                                data-correct={isCorrect}
                            >
                                {userAnswer || "—"}
                            </p>
                            {userSubtext && (
                                <p className="mt-0.5 inline-flex flex-wrap items-center justify-end gap-1.5 text-xs text-muted-foreground">
                                    <LangText lang={userSubtextLang}>{userSubtext}</LangText>
                                    {userSubtextBadge}
                                </p>
                            )}
                        </div>
                    </div>
                </div>

                {additionalInfo && <div className="pt-2 border-t border-border/50">{additionalInfo}</div>}
            </div>
        </div>
    )
}
