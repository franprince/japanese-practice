"use client"

import dynamic from "next/dynamic"
import { useCallback, useEffect, useRef, useState, type ComponentType } from "react"
import { useWordsetUpdate, type WordsetUpdateDeps } from "@/hooks/use-wordset-update"

type ReadyToasterProps = { onReady: () => void }

export function loadReadyToaster(
    importToaster: () => Promise<Pick<typeof import("@/components/ui/sonner"), "Toaster">> = () => import("@/components/ui/sonner"),
): Promise<ComponentType<ReadyToasterProps>> {
    return importToaster().then(({ Toaster }) => {
        function ReadyToaster({ onReady }: ReadyToasterProps) {
            useEffect(() => {
                onReady()
            }, [onReady])
            return <Toaster />
        }
        return ReadyToaster
    }, (error: unknown) => {
        console.warn("Failed to load toast notifications", error)
        return function MissingToaster() {
            return null
        }
    })
}

const LazyToaster = dynamic(() => loadReadyToaster(), { ssr: false })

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
