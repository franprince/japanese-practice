"use client"

import { useId } from "react"
import { Button } from "@/components/ui/button"
import { LiveRegion } from "@/components/ui/live-region"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogOverlay,
    DialogPortal,
    DialogTitle,
} from "@/components/ui/dialog"

interface MobileWordsetModalProps {
    open: boolean
    title: string
    message: string
    progress: number | null
    busy?: boolean
    statusMessage?: string
    error?: string | null
    onCancel: () => void
    onConfirm: () => void
    confirmDisabled?: boolean
    cancelDisabled?: boolean
    confirmLabel: string
    cancelLabel: string
}

export function MobileWordsetModal({
    open,
    title,
    message,
    progress,
    busy = false,
    statusMessage,
    error,
    onCancel,
    onConfirm,
    confirmDisabled = false,
    cancelDisabled = false,
    confirmLabel,
    cancelLabel,
}: MobileWordsetModalProps) {
    const statusId = useId()

    return (
        <Dialog
            open={open}
            onOpenChange={(nextOpen) => {
                if (!nextOpen && !cancelDisabled) onCancel()
            }}
        >
            <DialogPortal>
                <DialogOverlay />
                <DialogContent
                    data-testid="mobile-wordset-modal"
                    className="left-1/2 top-1/2 w-[calc(100%-2rem)] max-w-sm max-h-[90dvh] overflow-y-auto -translate-x-1/2 -translate-y-1/2 rounded-xl border-border/50 bg-card/95 p-6 backdrop-blur-sm space-y-4"
                    onKeyDown={(event) => event.stopPropagation()}
                    onEscapeKeyDown={(event) => {
                        if (cancelDisabled) event.preventDefault()
                    }}
                    onPointerDownOutside={(event) => {
                        if (cancelDisabled) event.preventDefault()
                    }}
                    onInteractOutside={(event) => {
                        if (cancelDisabled) event.preventDefault()
                    }}
                >
                    <div className="space-y-2">
                        <DialogTitle className="text-sm font-semibold text-foreground">{title}</DialogTitle>
                        <DialogDescription className="text-sm text-muted-foreground">{message}</DialogDescription>
                    </div>
                    <LiveRegion role="alert" className={error ? undefined : "!mt-0"}>
                        {error && <p className="text-sm text-destructive">{error}</p>}
                    </LiveRegion>
                    <LiveRegion role="status" className={busy ? undefined : "!mt-0"}>
                        {busy && (
                            <div className="space-y-2">
                                <div
                                    role="progressbar"
                                    aria-labelledby={statusMessage ? statusId : undefined}
                                    aria-label={statusMessage ? undefined : title}
                                    aria-valuemin={0}
                                    aria-valuemax={100}
                                    aria-valuenow={progress ?? undefined}
                                    className="h-2 w-full rounded-full bg-muted/40 overflow-hidden"
                                >
                                    <div
                                        className={`h-full bg-primary transition-[width] duration-200 ${progress === null ? "animate-pulse" : ""}`}
                                        style={{ width: progress === null ? "100%" : `${progress}%` }}
                                    />
                                </div>
                                <p id={statusId} className="text-xs text-muted-foreground text-right tabular-nums">
                                    {statusMessage}{progress !== null ? ` ${progress}%` : ""}
                                </p>
                            </div>
                        )}
                    </LiveRegion>
                    <div className="flex flex-wrap justify-end gap-2">
                        <Button
                            variant="ghost"
                            onClick={onCancel}
                            className="h-9"
                            disabled={cancelDisabled}
                        >
                            {cancelLabel}
                        </Button>
                        <Button
                            onClick={onConfirm}
                            className="h-9"
                            disabled={confirmDisabled}
                        >
                            {confirmLabel}
                        </Button>
                    </div>
                </DialogContent>
            </DialogPortal>
        </Dialog>
    )
}
