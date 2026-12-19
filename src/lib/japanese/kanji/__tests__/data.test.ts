import { afterEach, describe, expect, it, mock, spyOn } from "bun:test"
import { openDb, resetDbConnection } from "@/lib/core/db"
import {
    clearKanjiMemoryCache,
    getRandomKanji,
    getRandomOptions,
    loadKanjiByLevels,
    readKanjiCache,
    runKanjiTransaction,
    seedKanjiMemoryCache,
    writeKanjiCache,
    type CachedKanjiData,
} from "../data"
import type { KanjiEntry } from "@/types/japanese"

const entry = (char: string): KanjiEntry => ({ char, reading: char })

describe("getRandomKanji", () => {
    it("returns the only entry when the list has a single item and no exclude", () => {
        const only = entry("一")
        expect(getRandomKanji([only])).toBe(only)
    })

    it("does not hang when the single-entry list equals exclude", () => {
        const only = entry("一")
        // Must return within the test's normal timeout, not loop forever.
        expect(getRandomKanji([only], only)).toBe(only)
    })

    it("never returns the excluded entry when other candidates exist", () => {
        const a = entry("一")
        const b = entry("二")
        for (let i = 0; i < 20; i++) {
            expect(getRandomKanji([a, b], a)).toBe(b)
        }
    })
})

describe("getRandomOptions", () => {
    it("always includes the correct entry among the returned options", () => {
        const correct = entry("三")
        const pool = [correct, entry("四"), entry("五"), entry("六")]
        const options = getRandomOptions(pool, correct, 3)
        expect(options).toHaveLength(3)
        expect(options.some(o => o.char === correct.char)).toBe(true)
    })

    it("excludes alternate characters with the correct reading", () => {
        const correct = { char: "一", reading: "いち" }
        const pool = [correct, { char: "壱", reading: "いち" }, { char: "弌", reading: " いち " },
            { char: "二", reading: "に" }, { char: "三", reading: "さん" }]
        for (let attempt = 0; attempt < 20; attempt++) {
            const options = getRandomOptions(pool, correct)
            expect(new Set(options.map(option => option.char))).toEqual(new Set(["一", "二", "三"]))
        }
    })

    it("does not repeat distractor readings or pad a small pool", () => {
        const correct = { char: "一", reading: "いち" }
        const pool = [correct, { char: "二", reading: "に" }, { char: "弐", reading: "に" }]
        for (let attempt = 0; attempt < 20; attempt++) {
            const options = getRandomOptions(pool, correct)
            expect(options).toHaveLength(2)
            expect(options).toContain(correct)
            expect(new Set(options.map(option => option.reading)).size).toBe(2)
        }
        expect(getRandomOptions([correct, { char: "壱", reading: "いち" }], correct)).toEqual([correct])
    })

    it("excludes empty and whitespace-only distractor readings", () => {
        const correct = { char: "一", reading: "いち" }
        const pool = [correct, { char: "空", reading: "" }, { char: "白", reading: " \t " },
            { char: "二", reading: "に" }, { char: "三", reading: "さん" }]
        expect(new Set(getRandomOptions(pool, correct).map(option => option.char)))
            .toEqual(new Set(["一", "二", "三"]))
    })
})

interface MockKanjiIdbHarness<T> {
    req: IDBRequest<T>
    tx: IDBTransaction
    storeGet: ReturnType<typeof mock>
    storePut: ReturnType<typeof mock>
    close: ReturnType<typeof mock>
    open: () => Promise<IDBDatabase>
    fireRequest: (event: "success" | "error") => void
    fireTransaction: (event: "complete" | "error" | "abort") => void
}

function createKanjiIdbHarness<T>(initialResult: T): MockKanjiIdbHarness<T> {
    const req = {
        result: initialResult,
        error: null,
        onsuccess: null,
        onerror: null,
    } as unknown as IDBRequest<T>

    const storeGet = mock((_key: string) => req)
    const storePut = mock((_value: unknown, _key: string) => req)

    const tx = {
        objectStore: () => ({ get: storeGet, put: storePut }),
        error: null,
        oncomplete: null,
        onerror: null,
        onabort: null,
    } as unknown as IDBTransaction

    const close = mock(() => {})
    const open = async () =>
        ({
            transaction: () => tx,
            close,
        }) as unknown as IDBDatabase

    const fireRequest = (event: "success" | "error") => {
        const handler = (req as unknown as Record<string, ((ev: Event) => void) | null>)[`on${event}`]
        handler?.call(req, new Event(event))
    }

    const fireTransaction = (event: "complete" | "error" | "abort") => {
        const handler = (tx as unknown as Record<string, ((ev: Event) => void) | null>)[`on${event}`]
        handler?.call(tx, new Event(event))
    }

    return { req, tx, storeGet, storePut, close, open, fireRequest, fireTransaction }
}

describe("Kanji IndexedDB cache transactions and connection closing", () => {
    it("resolves readKanjiCache hit on transaction completion and closes the database", async () => {
        const expected = [entry("日"), entry("月")]
        const harness = createKanjiIdbHarness<CachedKanjiData | undefined>({
            data: expected,
            timestamp: 1_000_000,
        })

        let settled = false
        const pending = readKanjiCache("n5", harness.open, () => 1_001_000).then(result => {
            settled = true
            return result
        })

        await Promise.resolve()
        harness.fireRequest("success")
        await Promise.resolve()
        expect(settled).toBe(false)
        expect(harness.close).not.toHaveBeenCalled()

        harness.fireTransaction("complete")
        expect(await pending).toEqual(expected)
        expect(harness.storeGet).toHaveBeenCalledWith("kanji-level-v2-n5")
        expect(harness.close).toHaveBeenCalledTimes(1)
    })

    it("returns null and closes the database on readKanjiCache miss", async () => {
        const harness = createKanjiIdbHarness<CachedKanjiData | undefined>(undefined)

        const pending = readKanjiCache("n4", harness.open, () => 1_000_000)
        await Promise.resolve()
        harness.fireTransaction("complete")

        expect(await pending).toBeNull()
        expect(harness.close).toHaveBeenCalledTimes(1)
    })

    it("returns null and closes the database when cached kanji entry is expired", async () => {
        const eightDaysMs = 8 * 24 * 60 * 60 * 1000
        const harness = createKanjiIdbHarness<CachedKanjiData | undefined>({
            data: [entry("水")],
            timestamp: 1_000,
        })

        const pending = readKanjiCache("n3", harness.open, () => 1_000 + eightDaysMs)
        await Promise.resolve()
        harness.fireTransaction("complete")

        expect(await pending).toBeNull()
        expect(harness.close).toHaveBeenCalledTimes(1)
    })

    it("waits for tx.oncomplete rather than req.onsuccess on writeKanjiCache and closes the database", async () => {
        const harness = createKanjiIdbHarness<IDBValidKey>("kanji-level-v2-n5")
        const entries = [entry("火"), entry("木")]

        let settled = false
        const pending = writeKanjiCache("n5", entries, harness.open, () => 50_000).then(() => {
            settled = true
        })

        await Promise.resolve()
        harness.fireRequest("success")
        await Promise.resolve()
        expect(settled).toBe(false)
        expect(harness.close).not.toHaveBeenCalled()

        harness.fireTransaction("complete")
        await pending
        expect(settled).toBe(true)
        expect(harness.storePut).toHaveBeenCalledWith(
            { data: entries, timestamp: 50_000 },
            "kanji-level-v2-n5",
        )
        expect(harness.close).toHaveBeenCalledTimes(1)
    })

    it("closes the database and rejects runKanjiTransaction when req.onerror fires", async () => {
        const harness = createKanjiIdbHarness<undefined>(undefined)
        Object.defineProperty(harness.req, "error", {
            value: new Error("read request failed"),
        })

        const pending = runKanjiTransaction("readonly", store => store.get("kanji-level-n5"), harness.open)
        const outcome = pending.catch((err: unknown) => err)
        await Promise.resolve()
        harness.fireRequest("error")

        expect(await outcome).toBeInstanceOf(Error)
        expect(harness.close).toHaveBeenCalledTimes(1)
    })

    it("closes the database and rejects runKanjiTransaction when tx.onerror fires", async () => {
        const harness = createKanjiIdbHarness<IDBValidKey>("kanji-level-n5")
        Object.defineProperty(harness.tx, "error", {
            value: new Error("transaction commit failed"),
        })

        const pending = runKanjiTransaction(
            "readwrite",
            store => store.put({ data: [], timestamp: 1 }, "kanji-level-n5"),
            harness.open,
        )
        const outcome = pending.catch((err: unknown) => err)
        await Promise.resolve()
        harness.fireTransaction("error")

        expect(await outcome).toBeInstanceOf(Error)
        expect(harness.close).toHaveBeenCalledTimes(1)
    })

    it("closes the database and rejects runKanjiTransaction when tx.onabort fires after req.onsuccess", async () => {
        const harness = createKanjiIdbHarness<IDBValidKey>("kanji-level-n5")
        Object.defineProperty(harness.tx, "error", {
            value: new DOMException("Quota exceeded", "QuotaExceededError"),
        })

        const pending = runKanjiTransaction(
            "readwrite",
            store => store.put({ data: [], timestamp: 1 }, "kanji-level-n5"),
            harness.open,
        )
        const outcome = pending.catch((err: unknown) => err)
        await Promise.resolve()
        harness.fireRequest("success")
        harness.fireTransaction("abort")

        expect(await outcome).toMatchObject({ name: "QuotaExceededError" })
        expect(harness.close).toHaveBeenCalledTimes(1)
    })

    it("closes the database even when db.transaction throws synchronously", async () => {
        const close = mock(() => {})
        const openThrowingDb = async () =>
            ({
                transaction: () => {
                    throw new DOMException("Store missing", "NotFoundError")
                },
                close,
            }) as unknown as IDBDatabase

        const originalError = console.error
        console.error = mock(() => {})
        try {
            expect(await readKanjiCache("n5", openThrowingDb)).toBeNull()
            expect(close).toHaveBeenCalledTimes(1)

            await writeKanjiCache("n5", [entry("金")], openThrowingDb)
            expect(close).toHaveBeenCalledTimes(2)
        } finally {
            console.error = originalError
        }
    })
})

function installInstrumentedIndexedDb(options: { holdWrites?: boolean } = {}) {
    const originalIndexedDb = globalThis.indexedDB
    const storeMap = new Map<string, unknown>()
    let openCalls = 0
    let closeCalls = 0
    const transactions: Array<{ mode: IDBTransactionMode; keys: string[] }> = []

    const fakeIndexedDb = {
        open: () => {
            openCalls++
            const db = {
                objectStoreNames: { contains: () => true },
                onversionchange: null,
                onclose: null,
                onerror: null,
                close: () => {
                    closeCalls++
                },
                transaction: (_storeName: string, mode: IDBTransactionMode) => {
                    const record = { mode, keys: [] as string[] }
                    transactions.push(record)
                    const tx = {
                        error: null,
                        oncomplete: null as ((ev: Event) => void) | null,
                        onerror: null as ((ev: Event) => void) | null,
                        onabort: null as ((ev: Event) => void) | null,
                        abort: () => {
                            tx.onabort?.(new Event("abort"))
                        },
                        objectStore: () => ({
                            get: (key: string) => {
                                record.keys.push(key)
                                const req = {
                                    result: storeMap.get(key),
                                    error: null,
                                    onsuccess: null,
                                    onerror: null,
                                } as unknown as IDBRequest
                                queueMicrotask(() => {
                                    ;(req as unknown as { onsuccess: ((ev: Event) => void) | null }).onsuccess?.(
                                        new Event("success"),
                                    )
                                })
                                return req
                            },
                            put: (value: unknown, key: string) => {
                                record.keys.push(key)
                                storeMap.set(key, value)
                                const req = {
                                    result: key,
                                    error: null,
                                    onsuccess: null,
                                    onerror: null,
                                } as unknown as IDBRequest
                                queueMicrotask(() => {
                                    ;(req as unknown as { onsuccess: ((ev: Event) => void) | null }).onsuccess?.(
                                        new Event("success"),
                                    )
                                })
                                return req
                            },
                        }),
                    } as unknown as IDBTransaction
                    if (!(options.holdWrites && mode === "readwrite")) {
                        queueMicrotask(() => {
                            queueMicrotask(() => {
                                tx.oncomplete?.(new Event("complete"))
                            })
                        })
                    }
                    return tx
                },
            } as unknown as IDBDatabase

            const req = {
                result: db,
                error: null,
                onblocked: null as ((ev: Event) => void) | null,
                onupgradeneeded: null as ((ev: Event) => void) | null,
                onsuccess: null as ((ev: Event) => void) | null,
                onerror: null as ((ev: Event) => void) | null,
            }
            queueMicrotask(() => {
                req.onsuccess?.(new Event("success"))
            })
            return req as unknown as IDBOpenDBRequest
        },
    }

    resetDbConnection()
    Object.defineProperty(globalThis, "indexedDB", {
        value: fakeIndexedDb,
        configurable: true,
        writable: true,
    })

    return {
        get openCalls() {
            return openCalls
        },
        get closeCalls() {
            return closeCalls
        },
        transactions,
        storeMap,
        restore: () => {
            resetDbConnection()
            Object.defineProperty(globalThis, "indexedDB", {
                value: originalIndexedDb,
                configurable: true,
                writable: true,
            })
        },
    }
}

describe("loadKanjiByLevels batching, connection reuse, and memory seeding", () => {
    afterEach(() => {
        clearKanjiMemoryCache()
        resetDbConnection()
    })

    it("batches cold and warm Hard-mode loads into 1 open + 2 cold / 1 warm transactions and skips seeded n5", async () => {
        const idb = installInstrumentedIndexedDb()
        const fetchedUrls: string[] = []
        const fetchSpy = spyOn(globalThis, "fetch").mockImplementation(
            Object.assign(
                async (input: RequestInfo | URL) => {
                    const url = String(input)
                    fetchedUrls.push(url)
                    const level = url.replace("/kanji-", "").replace(".json", "")
                    return new Response(JSON.stringify([entry(`${level}-字`)]))
                },
                { preconnect: globalThis.fetch.preconnect },
            ),
        )

        try {
            const n5Seed = [entry("五")]
            seedKanjiMemoryCache("n5", n5Seed)

            // Cold Hard-mode load: n5 is seeded, n4-n1 miss IDB and are fetched + written in one batch.
            const cold = await loadKanjiByLevels(["n5", "n4", "n3", "n2", "n1"])
            expect(cold).toEqual([entry("五"), entry("n4-字"), entry("n3-字"), entry("n2-字"), entry("n1-字")])
            await new Promise(resolve => setTimeout(resolve, 0))
            expect(idb.openCalls).toBe(1)
            expect(idb.closeCalls).toBe(0)
            expect(idb.transactions).toEqual([
                { mode: "readonly", keys: ["kanji-level-v2-n4", "kanji-level-v2-n3", "kanji-level-v2-n2", "kanji-level-v2-n1"] },
                { mode: "readwrite", keys: ["kanji-level-v2-n4", "kanji-level-v2-n3", "kanji-level-v2-n2", "kanji-level-v2-n1"] },
            ])
            expect(fetchedUrls.sort()).toEqual([
                "/kanji-n1.json",
                "/kanji-n2.json",
                "/kanji-n3.json",
                "/kanji-n4.json",
            ])

            // Warm Hard-mode load: clear memory cache, re-seed n5, reuse active connection with 0 opens and 1 readonly tx.
            clearKanjiMemoryCache()
            seedKanjiMemoryCache("n5", n5Seed)
            await openDb()
            const opensBeforeWarm = idb.openCalls
            const txCountBeforeWarm = idb.transactions.length
            const fetchCountBeforeWarm = fetchedUrls.length

            const warm = await loadKanjiByLevels(["n5", "n4", "n3", "n2", "n1"])
            expect(warm).toEqual([entry("五"), entry("n4-字"), entry("n3-字"), entry("n2-字"), entry("n1-字")])
            expect(idb.openCalls - opensBeforeWarm).toBe(0)
            expect(idb.closeCalls).toBe(0)
            expect(fetchedUrls.length - fetchCountBeforeWarm).toBe(0)
            expect(idb.transactions.slice(txCountBeforeWarm)).toEqual([
                { mode: "readonly", keys: ["kanji-level-v2-n4", "kanji-level-v2-n3", "kanji-level-v2-n2", "kanji-level-v2-n1"] },
            ])
        } finally {
            fetchSpy.mockRestore()
            idb.restore()
        }
    })

    it("resolves fetched levels without waiting for the cache write to commit", async () => {
        const idb = installInstrumentedIndexedDb({ holdWrites: true })
        const fetchSpy = spyOn(globalThis, "fetch").mockImplementation(
            Object.assign(
                async (input: RequestInfo | URL) => {
                    const level = String(input).replace("/kanji-", "").replace(".json", "")
                    return new Response(JSON.stringify([entry(`${level}-字`)]))
                },
                { preconnect: globalThis.fetch.preconnect },
            ),
        )

        try {
            const result = await Promise.race([
                loadKanjiByLevels(["n4"]),
                new Promise<"timeout">(resolve => setTimeout(() => resolve("timeout"), 200)),
            ])
            expect(result).toEqual([entry("n4-字")])
            expect(idb.transactions.map(tx => tx.mode)).toEqual(["readonly", "readwrite"])
        } finally {
            fetchSpy.mockRestore()
            idb.restore()
        }
    })

    it("deduplicates concurrent overlapping loadKanjiByLevels requests per level", async () => {
        const idb = installInstrumentedIndexedDb()
        const fetchedUrls: string[] = []
        const fetchSpy = spyOn(globalThis, "fetch").mockImplementation(
            Object.assign(
                async (input: RequestInfo | URL) => {
                    const url = String(input)
                    fetchedUrls.push(url)
                    const level = url.replace("/kanji-", "").replace(".json", "")
                    return new Response(JSON.stringify([entry(`${level}-字`)]))
                },
                { preconnect: globalThis.fetch.preconnect },
            ),
        )

        try {
            const [medium, hard] = await Promise.all([
                loadKanjiByLevels(["n5", "n4", "n3"]),
                loadKanjiByLevels(["n5", "n4", "n3", "n2", "n1"]),
            ])

            expect(medium).toEqual([entry("n5-字"), entry("n4-字"), entry("n3-字")])
            expect(hard).toEqual([
                entry("n5-字"),
                entry("n4-字"),
                entry("n3-字"),
                entry("n2-字"),
                entry("n1-字"),
            ])
            expect(fetchedUrls.sort()).toEqual([
                "/kanji-n1.json",
                "/kanji-n2.json",
                "/kanji-n3.json",
                "/kanji-n4.json",
                "/kanji-n5.json",
            ])
            expect(idb.openCalls).toBe(1)
        } finally {
            fetchSpy.mockRestore()
            idb.restore()
        }
    })
})
