import { describe, expect, it, mock } from "bun:test"
import {
    getRandomKanji,
    getRandomOptions,
    readKanjiCache,
    runKanjiTransaction,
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
        expect(harness.storeGet).toHaveBeenCalledWith("kanji-level-n5")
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
        const harness = createKanjiIdbHarness<IDBValidKey>("kanji-level-n5")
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
            "kanji-level-n5",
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
