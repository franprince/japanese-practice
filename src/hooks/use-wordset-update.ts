"use client"

import { useEffect, useRef } from "react"
import type { toast as SonnerToast } from "sonner"
import { useI18n } from "@/lib/i18n"
import { subscribeWordsetUpdates, updateWordset } from "@/lib/japanese/wordsets"

export interface WordsetUpdateDeps {
    subscribe?: typeof subscribeWordsetUpdates
    update?: typeof updateWordset
    notify?: typeof SonnerToast
    loadToast?: () => Promise<typeof SonnerToast>
    onToastRequested?: () => Promise<void> | void
}

const defaultLoadToast = () => import("sonner").then((m) => m.toast)

export function useWordsetUpdate(deps: WordsetUpdateDeps = {}) {
    const subscribe = deps.subscribe ?? subscribeWordsetUpdates
    const update = deps.update ?? updateWordset
    const notify = deps.notify
    const loadToast = deps.loadToast ?? defaultLoadToast
    const onToastRequested = deps.onToastRequested
    const { t } = useI18n()
    const tRef = useRef(t)
    useEffect(() => {
        tRef.current = t
    }, [t])

    useEffect(() => {
        let active = true
        let toastPromise: Promise<typeof SonnerToast> | null = null

        const showToast = (fn: (toastFn: typeof SonnerToast) => void) => {
            if (notify) {
                fn(notify)
                return
            }
            const ready = onToastRequested?.()
            toastPromise ??= loadToast()
            void Promise.all([toastPromise, ready]).then(([toastFn]) => {
                if (active) fn(toastFn)
            }).catch((error) => {
                toastPromise = null
                console.warn("Failed to load toast notification module", error)
            })
        }

        const unsubscribe = subscribe(event => {
            if (event.type === "diagnostic" || event.type === "revalidation-failed") {
                console.warn("Wordset diagnostic", event)
            } else if (event.type === "update-available") {
                showToast((toastFn) => {
                    const translate = tRef.current
                    toastFn(translate("wordsetUpdate.availableTitle"), {
                        description: translate("wordsetUpdate.availableDescription"),
                        action: {
                            label: translate("wordsetUpdate.downloadAction"),
                            onClick: () => {
                                const currentTranslate = tRef.current
                                toastFn.promise(update(event.lang), {
                                    loading: currentTranslate("wordsetUpdate.downloading"),
                                    success: currentTranslate("wordsetUpdate.downloadComplete"),
                                    error: currentTranslate("wordsetUpdate.downloadError"),
                                })
                            },
                        },
                        duration: 10000,
                    })
                })
            } else if (event.type === "updated") {
                showToast((toastFn) => {
                    const translate = tRef.current
                    toastFn(translate("wordsetUpdate.readyTitle"), {
                        description: translate("wordsetUpdate.readyDescription"),
                        action: { label: translate("wordsetUpdate.refreshAction"), onClick: () => window.location.reload() },
                        duration: Infinity,
                    })
                })
            }
        })

        return () => {
            active = false
            unsubscribe()
        }
    }, [subscribe, update, notify, loadToast, onToastRequested])
}
