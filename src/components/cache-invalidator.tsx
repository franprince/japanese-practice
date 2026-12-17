"use client"

import dynamic from "next/dynamic"
import { useCallback, useEffect, useRef, useState } from "react"
import { useWordsetUpdate, type WordsetUpdateDeps } from "@/hooks/use-wordset-update"

const LazyToaster = dynamic(
    () =>
        import("@/components/ui/sonner").then(({ Toaster }) => {
            function ReadyToaster({ onReady }: { onReady: () => void }) {
                useEffect(() => {
                    onReady()
                }, [onReady])
                return <Toaster />
            }
            return ReadyToaster
        }),
    { ssr: false },
)

export function CacheInvalidator({ deps }: { deps?: WordsetUpdateDeps } = {}) {
    const [toasterActive, setToasterActive] = useState(false)
    const readyRef = useRef<{ promise: Promise<void>; resolve: () => void } | null>(null)

    const getReadyState = () => {
        if (!readyRef.current) {
            let resolve!: () => void
            const promise = new Promise<void>((res) => {
                resolve = res
            })
            readyRef.current = { promise, resolve }
        }
        return readyRef.current
    }

    const handleToastRequested = useCallback(() => {
        const state = getReadyState()
        setToasterActive(true)
        return state.promise
    }, [])

    const handleToasterReady = useCallback(() => {
        readyRef.current?.resolve()
    }, [])

    useWordsetUpdate({
        ...deps,
        onToastRequested: deps?.onToastRequested ?? handleToastRequested,
    })

    return toasterActive ? <LazyToaster onReady={handleToasterReady} /> : null
}
