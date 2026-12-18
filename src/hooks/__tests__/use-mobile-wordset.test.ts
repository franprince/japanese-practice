import { StrictMode } from "react"
import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test"
import { act, renderHook, waitFor } from "@testing-library/react"
import { useMobileWordset } from "../use-mobile-wordset"
import { WordsetAcquisition, type WordsetFetch } from "@/lib/japanese/wordsets"
import { fixtureManifest } from "@/test/wordset-fixture"
import type { WordSets } from "@/types/api"
import type { Language } from "@/lib/i18n"

const data: WordSets = { version: 1, hiraganaWords: [], katakanaWords: [] }
const originalFetch = globalThis.fetch
const originalMatchMedia = window.matchMedia
beforeEach(() => {
    window.matchMedia = (query: string) => ({ matches: query.includes("max-width: 768px") }) as MediaQueryList
    globalThis.fetch = mock(async () => new Response(JSON.stringify(fixtureManifest(data)))) as unknown as typeof fetch
})
afterEach(() => {
    globalThis.fetch = originalFetch
    window.matchMedia = originalMatchMedia
})

function harness(saveData = false) {
    const saved = new Map<string, unknown>()
    const fetcher = mock<WordsetFetch>(async () => new Response(JSON.stringify(data)))
    const confirmation = mock((_lang: string, _value: boolean) => {})
    const service = new WordsetAcquisition({
        storage: {
            read: async lang => saved.get(lang),
            write: async (lang, value) => { saved.set(lang, value) },
            remove: async lang => { saved.delete(lang) },
        },
        fetch: (input, init) => String(input).endsWith("manifest.json") ? Promise.resolve(new Response(JSON.stringify(fixtureManifest(data)))) : fetcher(input, init),
        mobile: () => true,
        saveData: () => saveData,
        confirmation,
    })
    return { service, fetcher, confirmation, saved }
}
async function waitForConsentModal(result: { current: ReturnType<typeof useMobileWordset> }) {
    await waitFor(() => {
        expect(result.current.mobileConfirmOpen).toBe(true)
        expect(result.current.busy).toBe(false)
    })
}

describe("mobile standard auto-load", () => {
    test("defaults mobile to words mode and auto-downloads starter wordset without modal", async () => {
        const h = harness(false)
        const { result } = renderHook(() => useMobileWordset("en", h.service))
        expect(result.current.isMobile).toBe(true)
        expect(result.current.gameType).toBe("words")
        await waitFor(() => expect(h.saved.has("en")).toBe(true))
        expect(result.current.gameType).toBe("words")
        expect(result.current.mobileConfirmOpen).toBe(false)
        expect(h.fetcher).toHaveBeenCalledTimes(1)
        expect(h.confirmation).toHaveBeenCalledWith("en", true)
    })

    test("switching UI language from EN to ES auto-loads es starter without modal or downgrade", async () => {
        const h = harness(false)
        const { result, rerender } = renderHook(({ lang }: { lang: Language }) => useMobileWordset(lang, h.service), { initialProps: { lang: "en" as Language } })
        await waitFor(() => expect(h.saved.has("en")).toBe(true))
        expect(result.current.gameType).toBe("words")
        rerender({ lang: "es" })
        expect(result.current.gameType).toBe("words")
        expect(result.current.mobileConfirmOpen).toBe(false)
        await waitFor(() => expect(h.saved.has("es")).toBe(true))
        expect(result.current.gameType).toBe("words")
        expect(result.current.mobileConfirmOpen).toBe(false)
        expect(h.fetcher).toHaveBeenCalledTimes(2)
    })

    test("offline download failure on standard connection keeps words mode without opening modal", async () => {
        const h = harness(false)
        h.fetcher.mockImplementation(async () => { throw new Error("offline") })
        const { result } = renderHook(() => useMobileWordset("en", h.service))
        await waitFor(() => expect(result.current.downloadError).toBe("words.downloadError.network"))
        expect(result.current.gameType).toBe("words")
        expect(result.current.mobileConfirmOpen).toBe(false)
    })

    test("guess mode remains available without downloading a wordset", async () => {
        const h = harness(false)
        const { result } = renderHook(() => useMobileWordset("en", h.service, "guess"))
        await waitFor(() => expect(result.current.busy).toBe(false))
        expect(result.current.gameType).toBe("guess")
        expect(h.fetcher).not.toHaveBeenCalled()
    })
})

describe("mobile Save-Data consent UI", () => {
    test("uses manifest byte metadata for consent size without downloading", async () => {
        const manifest = fixtureManifest(data)
        manifest.datasets.en.bytes = 12 * 1024 * 1024
        globalThis.fetch = mock(async () => new Response(JSON.stringify(manifest))) as unknown as typeof fetch
        const h = harness(true)
        const { result } = renderHook(() => useMobileWordset("en", h.service))
        await waitForConsentModal(result)
        await waitFor(() => expect(result.current.wordsetSizeMB).toBe(12))
        expect(result.current.wordsetSizeLabel).toBe("12 MB")
        expect(h.fetcher).not.toHaveBeenCalled()
    })

    test("displays mobile tier byte size in KB when manifest includes mobile metadata", async () => {
        const manifest = fixtureManifest(data, { version: 1 })
        manifest.datasets.en.bytes = 18 * 1024 * 1024
        manifest.datasets.en.mobile!.bytes = 90 * 1024
        globalThis.fetch = mock(async () => new Response(JSON.stringify(manifest))) as unknown as typeof fetch
        const h = harness(true)
        const { result } = renderHook(() => useMobileWordset("en", h.service))
        await waitForConsentModal(result)
        await waitFor(() => expect(result.current.wordsetSizeLabel).toBe("90 KB"))
        expect(result.current.wordsetSizeMB).toBe(0.1)
        expect(h.fetcher).not.toHaveBeenCalled()
    })

    test("failure keeps characters and the modal; retry activates words only after saving", async () => {
        const h = harness(true)
        h.fetcher.mockImplementationOnce(async () => new Response(null, { status: 503 }))
        const { result } = renderHook(() => useMobileWordset("en", h.service))
        await waitForConsentModal(result)
        expect(h.fetcher).not.toHaveBeenCalled()
        await act(async () => { await result.current.confirmWordMode() })
        expect(result.current.downloadError).toBe("words.downloadError.http")
        expect(result.current.mobileConfirmOpen).toBe(true)
        expect(result.current.gameType).toBe("characters")
        expect(h.confirmation).not.toHaveBeenCalledWith("en", true)
        await act(async () => { await result.current.confirmWordMode() })
        expect(result.current.downloadError).toBeNull()
        expect(result.current.mobileConfirmOpen).toBe(false)
        expect(result.current.gameType).toBe("words")
        expect(h.saved.get("en")).toMatchObject({ format: "compact-v1-bytes", version: data.version })
        expect(await h.service.readCache("en")).toMatchObject(data)
    })
    test("cancels a pending download and ignores a late response", async () => {
        const h = harness(true)
        let respond!: (response: Response) => void
        h.fetcher.mockImplementation(() => new Promise(resolve => { respond = resolve }))
        const { result } = renderHook(() => useMobileWordset("en", h.service))
        await waitForConsentModal(result)
        let pending!: Promise<void>
        act(() => { pending = result.current.confirmWordMode() })
        await waitFor(() => expect(h.fetcher).toHaveBeenCalledTimes(1))
        expect(result.current.busy).toBe(true)
        expect(result.current.downloadProgress).toBeNull()
        await act(async () => { result.current.cancelConfirm(); await pending })
        expect(h.fetcher.mock.calls[0]?.[1]?.signal?.aborted).toBe(true)
        await act(async () => { respond(new Response(JSON.stringify(data))); await new Promise(resolve => setTimeout(resolve, 0)) })
        expect(result.current.gameType).toBe("characters")
        expect(result.current.mobileConfirmOpen).toBe(false)
        expect(h.saved.size).toBe(0)
    })
    test("language switching aborts obsolete work and clears errors and progress", async () => {
        const h = harness(true)
        h.fetcher.mockImplementationOnce((_input, options) => new Promise((_resolve, reject) => {
            options?.signal?.addEventListener("abort", () => reject(options.signal?.reason))
        }))
        const { result, rerender } = renderHook(({ lang }: { lang: Language }) => useMobileWordset(lang, h.service), { initialProps: { lang: "en" as Language } })
        await waitForConsentModal(result)
        act(() => { void result.current.confirmWordMode() })
        await waitFor(() => expect(h.fetcher).toHaveBeenCalledTimes(1))
        rerender({ lang: "es" })
        await waitFor(() => expect(result.current.busy).toBe(false))
        expect(h.fetcher.mock.calls[0]?.[1]?.signal?.aborted).toBe(true)
        expect(result.current.downloadProgress).toBeNull()
        expect(result.current.downloadError).toBeNull()
        expect(result.current.gameType).toBe("characters")
        expect(result.current.wordsetSizeMB).toBe(0)
        await act(async () => { await result.current.confirmWordMode() })
        expect(h.saved.has("es")).toBe(true)
        expect(h.saved.has("en")).toBe(false)
        expect(result.current.gameType).toBe("words")
    })
    test("English and Japanese share cached availability without a second download", async () => {
        const h = harness(true)
        const { result, rerender } = renderHook(({ lang }: { lang: Language }) => useMobileWordset(lang, h.service), { initialProps: { lang: "en" as Language } })
        await waitForConsentModal(result)
        await act(async () => { await result.current.confirmWordMode() })
        rerender({ lang: "ja" })
        expect(result.current.gameType).toBe("words")
        expect(h.fetcher).toHaveBeenCalledTimes(1)
    })
    test("cancel after failure closes the modal without enabling words", async () => {
        const h = harness(true)
        h.fetcher.mockImplementation(async () => { throw new Error("offline") })
        const { result } = renderHook(() => useMobileWordset("en", h.service))
        await waitForConsentModal(result)
        await act(async () => { await result.current.confirmWordMode() })
        act(() => result.current.cancelConfirm())
        expect(result.current.mobileConfirmOpen).toBe(false)
        expect(result.current.gameType).toBe("characters")
        expect(result.current.downloadError).toBeNull()
    })
    test("unmount aborts a pending download", async () => {
        const h = harness(true)
        h.fetcher.mockImplementation((_input, options) => new Promise((_resolve, reject) => {
            options?.signal?.addEventListener("abort", () => reject(options.signal?.reason))
        }))
        const { result, unmount } = renderHook(() => useMobileWordset("en", h.service))
        await waitForConsentModal(result)
        act(() => { void result.current.confirmWordMode() })
        await waitFor(() => expect(h.fetcher).toHaveBeenCalledTimes(1))
        unmount()
        expect(h.fetcher.mock.calls[0]?.[1]?.signal?.aborted).toBe(true)
    })
})


test("acquisition snapshots are stable while idle and Strict Mode never downloads without consent on Save-Data", async () => {
    const h = harness(true)
    expect(h.service.state("en")).toBe(h.service.state("ja"))
    expect(h.service.state("es")).toBe(h.service.state("es"))
    const { result } = renderHook(() => useMobileWordset("en", h.service), { wrapper: StrictMode })
    await waitForConsentModal(result)
    expect(result.current.gameType).toBe("characters")
    expect(result.current.mobileConfirmOpen).toBe(true)
    expect(h.fetcher).not.toHaveBeenCalled()
})

describe("desktop gating", () => {
    test("skips manifest metadata fetches and acquisition subscriptions on desktop with zero re-renders during chunked download", async () => {
        window.matchMedia = () => ({ matches: false }) as MediaQueryList
        const manifestFetch = mock(async () => new Response(JSON.stringify(fixtureManifest(data))))
        globalThis.fetch = manifestFetch as unknown as typeof fetch

        const saved = new Map<string, unknown>()
        const body = JSON.stringify(data) + " ".repeat(4096)
        const payloadBytes = new TextEncoder().encode(body)
        const digest = await crypto.subtle.digest("SHA-256", payloadBytes)
        const checksum = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("")
        const manifest = fixtureManifest(data)
        manifest.datasets.en.bytes = payloadBytes.byteLength
        manifest.datasets.en.checksum = checksum
        manifest.datasets.en.url = `/wordsets/en-${checksum}.json`

        const service = new WordsetAcquisition({
            storage: {
                read: async lang => saved.get(lang),
                write: async (lang, value) => { saved.set(lang, value) },
                remove: async lang => { saved.delete(lang) },
            },
            fetch: async input => {
                if (String(input).endsWith("manifest.json")) {
                    return new Response(JSON.stringify(manifest))
                }
                return new Response(new ReadableStream<Uint8Array>({
                    start(controller) {
                        for (let offset = 0; offset < payloadBytes.byteLength; offset += 16) {
                            controller.enqueue(payloadBytes.subarray(offset, Math.min(offset + 16, payloadBytes.byteLength)))
                        }
                        controller.close()
                    },
                }))
            },
            mobile: () => false,
            confirmation: () => {},
        })

        const subscribeSpy = mock(service.subscribe.bind(service))
        service.subscribe = subscribeSpy

        let renderCount = 0
        const { result, rerender } = renderHook(
            ({ lang }: { lang: Language }) => {
                renderCount += 1
                return useMobileWordset(lang, service)
            },
            { initialProps: { lang: "en" as Language } },
        )

        expect(result.current.isMobile).toBe(false)
        expect(result.current.gameType).toBe("words")
        expect(result.current.busy).toBe(false)
        expect(result.current.downloadProgress).toBeNull()
        expect(result.current.wordsetSizeMB).toBe(13)
        expect(manifestFetch).not.toHaveBeenCalled()
        expect(subscribeSpy).not.toHaveBeenCalled()

        const rendersBeforeDownload = renderCount
        await act(async () => {
            await service.acquire("en")
        })

        expect(renderCount).toBe(rendersBeforeDownload)
        expect(manifestFetch).not.toHaveBeenCalled()
        expect(subscribeSpy).not.toHaveBeenCalled()

        rerender({ lang: "es" })
        expect(result.current.wordsetSizeMB).toBe(2.5)
        expect(manifestFetch).not.toHaveBeenCalled()
    })
})
