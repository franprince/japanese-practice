import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react"
import { useMobileDevice } from "./use-mobile-device"
import type { Language } from "@/lib/i18n"
import type { WordsGameType } from "@/types/game"
import {
    ConsentRequired, isMobileDevice, normalizeLang, wordsetAcquisition,
    type WordsetAcquisition,
} from "@/lib/japanese/wordsets"

const idleStates = {
    en: { lang: "en", status: "idle" },
    es: { lang: "es", status: "idle" },
} as const

const formatWordsetSize = (bytes: number): string => {
    if (bytes >= 1024 * 1024) {
        return `${Math.round((bytes / 1024 / 1024) * 10) / 10} MB`
    }
    return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

export const useMobileWordset = (lang: Language, acquisition: WordsetAcquisition = wordsetAcquisition, preferredType: WordsGameType | null = null) => {
    const datasetLang = normalizeLang(lang)
    const mobile = useMobileDevice()
    const [selectedType, setSelectedType] = useState<WordsGameType | null>(null)
    const [modal, setModal] = useState({ lang: datasetLang, open: false, dismissed: false })
    const [size, setSize] = useState<{ lang: string; bytes: number } | null>(null)
    const [checkedLang, setCheckedLang] = useState<string | null>(null)
    const active = useRef<AbortController | null>(null)
    const selected = useRef<WordsGameType | null>(null)
    const isMobile = mobile === true
    const desiredType = selectedType ?? preferredType ?? (mobile === null ? "characters" : "words")
    // The server and desktop never acquire a mobile dataset. Their stable snapshot must stay idle.
    const serverState = idleStates[datasetLang]
    const subscribe = useCallback((notify: () => void) => {
        if (mobile !== true) return () => {}
        return acquisition.subscribe(next => {
            if (next.lang === datasetLang) notify()
        })
    }, [acquisition, datasetLang, mobile])
    const snapshot = useCallback(
        () => (mobile === true ? acquisition.state(datasetLang) : serverState),
        [acquisition, datasetLang, mobile, serverState],
    )
    const serverSnapshot = useCallback(() => serverState, [serverState])
    const currentState = useSyncExternalStore(subscribe, snapshot, serverSnapshot)

    const dismissed = modal.lang === datasetLang && modal.dismissed
    const mobileConfirmOpen =
        (modal.lang === datasetLang && modal.open) ||
        (isMobile && checkedLang === datasetLang && !dismissed && desiredType === "words" && currentState.status === "awaiting-consent")

    useEffect(() => {
        if (mobile !== true || desiredType !== "words") return
        const controller = new AbortController()
        active.current = controller
        acquisition.acquire(datasetLang, { signal: controller.signal, verifyCache: true }).then(() => {
            if (!controller.signal.aborted) {
                setCheckedLang(datasetLang)
                setModal(current => current.lang === datasetLang && current.open ? { lang: datasetLang, open: false, dismissed: false } : current)
            }
        }).catch(error => {
            if (controller.signal.aborted) return
            setCheckedLang(datasetLang)
            if (error instanceof ConsentRequired) {
                setModal({ lang: datasetLang, open: true, dismissed: false })
            } else {
                console.warn("Wordset acquisition failed", error)
            }
        })
        return () => { controller.abort(); active.current?.abort() }
    }, [acquisition, datasetLang, mobile, desiredType])

    useEffect(() => {
        if (!isMobile || !mobileConfirmOpen) return
        const controller = new AbortController()
        acquisition.getMetadata(datasetLang, "mobile", controller.signal)
            .then(metadata => {
                if (!controller.signal.aborted) {
                    setSize({ lang: datasetLang, bytes: metadata.bytes })
                }
            }).catch(error => {
                if (!controller.signal.aborted) console.warn("Wordset size unavailable; using estimate", error)
            })
        return () => controller.abort()
    }, [acquisition, datasetLang, isMobile, mobileConfirmOpen])

    const requestWords = useCallback(async (consent: boolean) => {
        active.current?.abort()
        const controller = new AbortController()
        active.current = controller
        if (consent) setModal({ lang: datasetLang, open: true, dismissed: false })
        try {
            await acquisition.acquire(datasetLang, { consent, signal: controller.signal, verifyCache: true })
            if (controller.signal.aborted) return
            setModal({ lang: datasetLang, open: false, dismissed: false })
        } catch (error) {
            if (controller.signal.aborted) return
            if (error instanceof ConsentRequired) {
                setModal({ lang: datasetLang, open: true, dismissed: false })
            } else {
                console.warn("Wordset acquisition failed", error)
            }
        }
    }, [acquisition, datasetLang])

    const setGameType = useCallback((type: WordsGameType) => {
        selected.current = type
        setSelectedType(type)
        if (type === "words" && isMobileDevice()) {
            if (desiredType === "words") void requestWords(false)
            return
        }
        active.current?.abort()
        setModal({ lang: datasetLang, open: false, dismissed: true })
    }, [desiredType, requestWords, datasetLang])
    const confirmWordMode = useCallback(() => {
        selected.current = "words"
        setSelectedType("words")
        return requestWords(true)
    }, [requestWords])
    const cancelConfirm = useCallback(() => {
        active.current?.abort()
        selected.current = "characters"
        setSelectedType("characters")
        setModal({ lang: datasetLang, open: false, dismissed: true })
    }, [datasetLang])

    const awaitingConsent = isMobile && desiredType === "words" && (mobileConfirmOpen || currentState.status === "awaiting-consent")
    const busy = !dismissed && ["checking-cache", "downloading", "persisting"].includes(currentState.status)
    const downloadProgress = !dismissed && currentState.status === "downloading" && currentState.total
        ? Math.min(99, Math.floor(currentState.received / currentState.total * 100))
        : !dismissed && currentState.status === "persisting" ? 99 : null
    const cachedMetadata = isMobile ? acquisition.peekMetadata(datasetLang, "mobile") : null
    const knownBytes = size?.lang === datasetLang ? size.bytes : cachedMetadata?.bytes ?? null
    const defaultBytes = isMobile ? 90 * 1024 : (datasetLang === "es" ? 2.5 : 13) * 1024 * 1024
    const sizeBytes = knownBytes ?? defaultBytes
    const knownSizeMB = knownBytes !== null ? Math.round(knownBytes / 1024 / 1024 * 10) / 10 : null
    return {
        gameType: awaitingConsent ? "characters" as const : desiredType,
        isMobile, mobileConfirmOpen, downloadProgress, busy,
        downloadError: !dismissed && currentState.status === "failed" ? currentState.error.messageKey : null,
        persisting: currentState.status === "persisting",
        wordsetSizeMB: knownSizeMB ?? (isMobile ? 0.1 : datasetLang === "es" ? 2.5 : 13),
        wordsetSizeLabel: formatWordsetSize(sizeBytes),
        setGameType, confirmWordMode, cancelConfirm,
    }
}
