"use client"

import { useEffect } from "react"
import type React from "react"
import { Check, X } from "lucide-react"
import { cn } from "@/lib/core"
import type { Language, TranslationKey } from "@/lib/i18n"
import { LangText } from "@/components/ui/lang-text"
import { useAnnounce, type LiveAnnouncementPart } from "@/components/ui/live-region"
import { SpeakButton } from "@/components/ui/speak-button"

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
    actions?: React.ReactNode
    speechText?: string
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
    actions,
    speechText,
    t,
    className,
}: ResultDisplayProps) {
    const announce = useAnnounce()
    const statusLabel = isCorrect ? t("correct") : t("incorrect")
    const correctAnswerLabel = t("correctAnswer")

    useEffect(() => {
        const secondarySegments: LiveAnnouncementPart[] = []
        if (romaji) {
            secondarySegments.push(romajiLang ? { text: romaji, lang: romajiLang } : romaji)
        }
        if (expectedSubtext) {
            if (secondarySegments.length > 0) secondarySegments.push(", ")
            secondarySegments.push(
                expectedSubtextLang ? { text: expectedSubtext, lang: expectedSubtextLang } : expectedSubtext,
            )
        }

        const segments: LiveAnnouncementPart[] = [
            `${statusLabel} ${correctAnswerLabel}: `,
            expectedAnswerLang ? { text: expectedAnswer, lang: expectedAnswerLang } : expectedAnswer,
            ...(secondarySegments.length > 0 ? [" (", ...secondarySegments, ")"] : []),
        ]
        announce(segments)
    }, [
        announce,
        statusLabel,
        correctAnswerLabel,
        expectedAnswer,
        expectedAnswerLang,
        romaji,
        romajiLang,
        expectedSubtext,
        expectedSubtextLang,
    ])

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
