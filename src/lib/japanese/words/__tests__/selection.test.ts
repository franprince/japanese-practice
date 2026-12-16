import { afterEach, describe, expect, spyOn, test } from "bun:test"
import { FILTERED_WORD_CACHE_MAX, getRandomWord } from "../selection"
import { wordsetAcquisition } from "../../wordsets"
import type { JapaneseWord } from "@/types/japanese"
import type { WordSets } from "@/types/api"

const restores: (() => void)[] = []
afterEach(() => { restores.splice(0).reverse().forEach(restore => restore()) })
const word = (kana: string, groups: string[], extra: Partial<JapaneseWord> = {}): JapaneseWord =>
    ({ kana, romaji: "a", type: "hiragana", groups, ...extra })
function supply(data: WordSets) {
    const load = spyOn(wordsetAcquisition, "acquire").mockResolvedValue(data)
    const device = spyOn(window, "matchMedia").mockReturnValue({ matches: false } as MediaQueryList)
    const random = spyOn(Math, "random").mockReturnValue(0)
    restores.push(() => load.mockRestore(), () => device.mockRestore(), () => random.mockRestore())
    return { load, random }
}

async function emitWordsetUpdated(lang: "en" | "es", data: WordSets) {
    const payload = JSON.stringify(data)
    const bytes = new TextEncoder().encode(payload)
    const digest = await crypto.subtle.digest("SHA-256", bytes)
    const checksum = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("")
    const meta = { language: lang, version: data.version, bytes: bytes.byteLength, checksum, url: `/wordsets/${lang}-${checksum}.json` }
    const otherLang = lang === "en" ? "es" : "en"
    const manifest = {
        schemaVersion: 1,
        datasets: {
            [lang]: meta,
            [otherLang]: { ...meta, language: otherLang, url: `/wordsets/${otherLang}-${checksum}.json` },
        },
    }
    const fetchSpy = spyOn(globalThis, "fetch").mockImplementation((async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.includes("manifest")) {
            return new Response(JSON.stringify(manifest), { status: 200 })
        }
        return new Response(bytes, { status: 200 })
    }) as typeof fetch)
    const prevIndexedDB = globalThis.indexedDB
    const fakeDb = {
        close: () => {},
        transaction: () => {
            const tx = {
                oncomplete: null as (() => void) | null,
                onerror: null as (() => void) | null,
                onabort: null as (() => void) | null,
                abort: () => {},
                objectStore: () => ({
                    put: () => {
                        queueMicrotask(() => tx.oncomplete?.())
                        return { result: undefined, onerror: null }
                    },
                }),
            }
            return tx
        },
    }
    ;(globalThis as unknown as { indexedDB: unknown }).indexedDB = {
        open: () => {
            const req = { result: fakeDb, onsuccess: null as (() => void) | null }
            queueMicrotask(() => req.onsuccess?.())
            return req
        },
    }
    try {
        await wordsetAcquisition.update(lang)
    } finally {
        fetchSpy.mockRestore()
        ;(globalThis as unknown as { indexedDB: unknown }).indexedDB = prevIndexedDB
    }
}

describe("vocabulary selection contract", () => {
    test("selects the script pool and includes bothForms in mixed/custom mode", async () => {
        const hiragana = word("あ", ["pool"])
        const katakana = word("ア", ["pool"], { type: "katakana" })
        const mixed = word("あア", ["pool"])
        const data = { version: 1, hiraganaWords: [hiragana], katakanaWords: [katakana], bothForms: [mixed] }
        const original = structuredClone(data)
        const { random } = supply(data)
        const filter = { selectedGroups: ["pool"], minLength: 1, maxLength: 2 }
        expect(await getRandomWord("hiragana", filter, "en")).toBe(hiragana)
        expect(await getRandomWord("katakana", filter, "en")).toBe(katakana)
        random.mockReturnValue(0.99)
        expect(await getRandomWord("both", filter, "en")).toBe(mixed)
        expect(await getRandomWord("custom", filter, "en")).toBe(mixed)
        expect(data).toEqual(original)
    })
    test("requires every group, includes both length bounds, and excludes blacklisted meanings", async () => {
        const first = word("ああ", ["bounds"])
        const last = word("あああ", ["bounds"])
        supply({ version: 1, hiraganaWords: [word("あ", ["bounds"]), first, last,
            word("ああああ", ["bounds"]), word("ああ", ["bounds", "outside"]),
            word("ああ", ["bounds"], { meaning: "SEXUAL material" })], katakanaWords: [] })
        const filter = { selectedGroups: ["bounds"], minLength: 2, maxLength: 3 }
        expect(await getRandomWord("hiragana", filter, "en")).toBe(first)
        const random = spyOn(Math, "random").mockReturnValue(0.99)
        try { expect(await getRandomWord("hiragana", filter, "en")).toBe(last) }
        finally { random.mockRestore() }
        expect(filter).toEqual({ selectedGroups: ["bounds"], minLength: 2, maxLength: 3 })
    })
    test("empty selected groups and pools return null", async () => {
        supply({ version: 1, hiraganaWords: [word("あ", ["empty"])], katakanaWords: [] })
        expect(await getRandomWord("hiragana", { selectedGroups: [], minLength: 7, maxLength: 8 }, "es")).toBeNull()
        expect(await getRandomWord("katakana", { selectedGroups: ["empty"], minLength: 1, maxLength: 1 }, "es")).toBeNull()
    })
    test("equivalent group order and English/Japanese reuse the same cached pool", async () => {
        const original = word("あ", ["cached-a", "cached-b"])
        const { load } = supply({ version: 1, hiraganaWords: [original], katakanaWords: [] })
        const filter = { selectedGroups: ["cached-a", "cached-b"], minLength: 1, maxLength: 1 }
        expect(await getRandomWord("hiragana", filter, "en")).toBe(original)
        load.mockResolvedValue({ version: 2, hiraganaWords: [word("い", original.groups)], katakanaWords: [] })
        expect(await getRandomWord("hiragana", { ...filter, selectedGroups: [...filter.selectedGroups].reverse() }, "ja")).toBe(original)
    })
    test("cached mixed-mode hits skip pool composition", async () => {
        const original = word("あ", ["cache-hit-skip"])
        const { load } = supply({ version: 1, hiraganaWords: [original], katakanaWords: [] })
        const filter = { selectedGroups: ["cache-hit-skip"], minLength: 1, maxLength: 1 }
        expect(await getRandomWord("both", filter, "en")).toBe(original)

        let getterCalls = 0
        const instrumentedSets = {
            version: 1,
            get hiraganaWords() {
                getterCalls += 1
                return [original]
            },
            katakanaWords: [],
        }
        load.mockResolvedValue(instrumentedSets)
        expect(await getRandomWord("both", filter, "en")).toBe(original)
        expect(getterCalls).toBe(0)
    })
    test("sanitizes each loaded WordSets reference once and skips blacklist scans on subsequent misses", async () => {
        let meaningReads = 0
        const cleanWord: JapaneseWord = {
            kana: "ああ",
            romaji: "aa",
            type: "hiragana",
            groups: ["sanitize-once"],
            get meaning() {
                meaningReads += 1
                return "safe word"
            },
        }
        const blockedWord = word("ああ", ["sanitize-once"], { meaning: "explicit SEXUAL gloss" })
        const dataset: WordSets = { version: 1, hiraganaWords: [blockedWord, cleanWord], katakanaWords: [] }
        supply(dataset)

        expect(await getRandomWord("hiragana", { selectedGroups: ["sanitize-once"], minLength: 2, maxLength: 2 }, "en")).toBe(cleanWord)
        expect(meaningReads).toBe(1)

        expect(await getRandomWord("hiragana", { selectedGroups: ["sanitize-once"], minLength: 1, maxLength: 3 }, "en")).toBe(cleanWord)
        expect(meaningReads).toBe(1)
    })
    test("mixed and custom cache misses filter source pools without full-array spread copies", async () => {
        let iteratorCalls = 0
        const trackSpread = (items: JapaneseWord[]) => new Proxy(items, {
            get(target, prop, receiver) {
                if (prop === Symbol.iterator) iteratorCalls += 1
                return Reflect.get(target, prop, receiver)
            },
        })
        const h = word("あ", ["no-spread"])
        const k = word("ア", ["no-spread"], { type: "katakana" })
        const b = word("あア", ["no-spread"])
        const { random } = supply({
            version: 1,
            hiraganaWords: trackSpread([h]),
            katakanaWords: trackSpread([k]),
            bothForms: trackSpread([b]),
        })
        random.mockReturnValue(0.99)
        const filter = { selectedGroups: ["no-spread"], minLength: 1, maxLength: 2 }
        expect(await getRandomWord("both", filter, "en")).toBe(b)
        expect(await getRandomWord("custom", filter, "en")).toBe(b)
        expect(iteratorCalls).toBe(0)
    })
    test("evicts the least-recently-used filtered pool past the cache cap", async () => {
        const makeGroup = (index: number) => `lru-evict-${index}`
        const initialWords = Array.from({ length: FILTERED_WORD_CACHE_MAX + 1 }, (_, i) => word("あ", [makeGroup(i)]))
        const updatedWords = Array.from({ length: FILTERED_WORD_CACHE_MAX + 1 }, (_, i) => word("い", [makeGroup(i)]))
        const { load } = supply({ version: 1, hiraganaWords: initialWords, katakanaWords: [] })

        for (let i = 0; i < FILTERED_WORD_CACHE_MAX; i += 1) {
            const picked = await getRandomWord("hiragana", { selectedGroups: [makeGroup(i)], minLength: 1, maxLength: 1 }, "en")
            expect(picked).toBe(initialWords[i]!)
        }

        // Refresh entry 0 so entry 1 becomes the least-recently-used entry.
        expect(await getRandomWord("hiragana", { selectedGroups: [makeGroup(0)], minLength: 1, maxLength: 1 }, "en"))
            .toBe(initialWords[0]!)

        // Insert one more entry to trigger LRU eviction of entry 1.
        expect(await getRandomWord("hiragana", { selectedGroups: [makeGroup(FILTERED_WORD_CACHE_MAX)], minLength: 1, maxLength: 1 }, "en"))
            .toBe(initialWords[FILTERED_WORD_CACHE_MAX]!)

        load.mockResolvedValue({ version: 2, hiraganaWords: updatedWords, katakanaWords: [] })

        // Entry 0 was refreshed and should still hit the cache; entry 1 was evicted and should reload.
        expect(await getRandomWord("hiragana", { selectedGroups: [makeGroup(0)], minLength: 1, maxLength: 1 }, "en"))
            .toBe(initialWords[0]!)
        expect(await getRandomWord("hiragana", { selectedGroups: [makeGroup(1)], minLength: 1, maxLength: 1 }, "en"))
            .toBe(updatedWords[1]!)
    })
    test("clears cached pools for the updated language only when wordsetAcquisition emits updated", async () => {
        const enV1 = word("あ", ["update-invalidation"])
        const enV2 = word("い", ["update-invalidation"])
        const esV1 = word("う", ["update-invalidation"])
        const esV2 = word("え", ["update-invalidation"])
        const { load } = supply({ version: 1, hiraganaWords: [enV1], katakanaWords: [] })
        const filter = { selectedGroups: ["update-invalidation"], minLength: 1, maxLength: 1 }

        load.mockImplementation(async lang => (
            lang === "es"
                ? { version: 1, hiraganaWords: [esV1], katakanaWords: [] }
                : { version: 1, hiraganaWords: [enV1], katakanaWords: [] }
        ))
        expect(await getRandomWord("hiragana", filter, "en")).toBe(enV1)
        expect(await getRandomWord("hiragana", filter, "es")).toBe(esV1)

        load.mockImplementation(async lang => (
            lang === "es"
                ? { version: 2, hiraganaWords: [esV2], katakanaWords: [] }
                : { version: 2, hiraganaWords: [enV2], katakanaWords: [] }
        ))

        await emitWordsetUpdated("en", { version: 2, hiraganaWords: [enV2], katakanaWords: [] })

        expect(await getRandomWord("hiragana", filter, "en")).toBe(enV2)
        expect(await getRandomWord("hiragana", filter, "ja")).toBe(enV2)
        expect(await getRandomWord("hiragana", filter, "es")).toBe(esV1)
    })
    test("preserves original acquisition errors and legacy consent error identity", async () => {
        const { load } = supply({ version: 1, hiraganaWords: [], katakanaWords: [] })
        const offline = new Error("offline")
        load.mockRejectedValue(offline)
        await expect(getRandomWord("both")).rejects.toBe(offline)
        const consent = new Error("Wordset fetch blocked until user confirms")
        load.mockRejectedValue(consent)
        await expect(getRandomWord("both")).rejects.toBe(consent)
        expect(consent).toHaveProperty("code", "MOBILE_AUTH_REQUIRED")
    })
})
