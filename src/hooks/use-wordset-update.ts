"use client"

import { useEffect, useRef } from "react"
import { toast } from "sonner"
import { useI18n } from "@/lib/i18n"
import { subscribeWordsetUpdates, updateWordset } from "@/lib/japanese/wordsets"

interface WordsetUpdateDeps {
    subscribe?: typeof subscribeWordsetUpdates
    update?: typeof updateWordset
    notify?: typeof toast
}

export function useWordsetUpdate(deps: WordsetUpdateDeps = {}) {
    const subscribe = deps.subscribe ?? subscribeWordsetUpdates
    const update = deps.update ?? updateWordset
    const notify = deps.notify ?? toast
    const { t } = useI18n()
    const tRef = useRef(t)
    useEffect(() => {
        tRef.current = t
    }, [t])

    useEffect(() => subscribe(event => {
        const translate = tRef.current
        if (event.type === "diagnostic" || event.type === "revalidation-failed") {
            console.warn("Wordset diagnostic", event)
        } else if (event.type === "update-available") {
            notify(translate("wordsetUpdate.availableTitle"), {
                description: translate("wordsetUpdate.availableDescription"),
                action: {
                    label: translate("wordsetUpdate.downloadAction"),
                    onClick: () => {
                        const currentTranslate = tRef.current
                        notify.promise(update(event.lang), {
                            loading: currentTranslate("wordsetUpdate.downloading"),
                            success: currentTranslate("wordsetUpdate.downloadComplete"),
                            error: currentTranslate("wordsetUpdate.downloadError"),
                        })
                    },
                },
                duration: 10000,
            })
        } else if (event.type === "updated") {
            notify(translate("wordsetUpdate.readyTitle"), {
                description: translate("wordsetUpdate.readyDescription"),
                action: { label: translate("wordsetUpdate.refreshAction"), onClick: () => window.location.reload() },
                duration: Infinity,
            })
        }
    }), [subscribe, update, notify])
}
