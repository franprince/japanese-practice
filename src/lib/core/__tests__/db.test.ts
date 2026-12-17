import { afterEach, describe, expect, it, mock } from "bun:test"
import { openDb, resetDbConnection, runDbBatchTransaction, runDbTransaction } from "../db"

interface MockIdbHarness<T> {
    req: IDBRequest<T>
    tx: IDBTransaction
    store: IDBObjectStore
    transaction: ReturnType<typeof mock>
    objectStore: ReturnType<typeof mock>
    abortTx: ReturnType<typeof mock>
    close: ReturnType<typeof mock>
    open: () => Promise<IDBDatabase>
    fireRequest: (event: "success" | "error") => void
    fireTransaction: (event: "complete" | "error" | "abort") => void
}

function createIdbHarness<T>(initialResult: T): MockIdbHarness<T> {
    const req = {
        result: initialResult,
        error: null,
        onsuccess: null,
        onerror: null,
    } as unknown as IDBRequest<T>

    const store = {
        get: mock(() => req),
        put: mock(() => req),
    } as unknown as IDBObjectStore

    const objectStore = mock((_name: string) => store)
    const abortTx = mock(() => {
        fireTransaction("abort")
    })

    const tx = {
        objectStore,
        abort: abortTx,
        error: null,
        oncomplete: null,
        onerror: null,
        onabort: null,
    } as unknown as IDBTransaction

    const transaction = mock((_storeName: string, _mode: IDBTransactionMode) => tx)
    const close = mock(() => {})
    const open = async () =>
        ({
            transaction,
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

    return { req, tx, store, transaction, objectStore, abortTx, close, open, fireRequest, fireTransaction }
}

describe("runDbTransaction", () => {
    it("waits for tx.oncomplete, resolves req.result, and closes the database", async () => {
        const harness = createIdbHarness({ value: 42 })

        let settled = false
        const pending = runDbTransaction(
            "testStore",
            "readonly",
            store => store.get("key"),
            harness.open,
        ).then(result => {
            settled = true
            return result
        })

        await Promise.resolve()
        harness.fireRequest("success")
        await Promise.resolve()
        expect(settled).toBe(false)
        expect(harness.close).not.toHaveBeenCalled()

        harness.fireTransaction("complete")
        expect(await pending).toEqual({ value: 42 })
        expect(harness.transaction).toHaveBeenCalledWith("testStore", "readonly")
        expect(harness.objectStore).toHaveBeenCalledWith("testStore")
        expect(harness.close).toHaveBeenCalledTimes(1)
    })

    it("rejects with tx.error on tx.onerror and closes the database", async () => {
        const harness = createIdbHarness("ok")
        const txError = new Error("transaction failed")
        Object.defineProperty(harness.tx, "error", { value: txError })

        const pending = runDbTransaction("testStore", "readwrite", () => harness.req, harness.open)
        const outcome = pending.catch((err: unknown) => err)
        await Promise.resolve()
        harness.fireTransaction("error")

        expect(await outcome).toBe(txError)
        expect(harness.close).toHaveBeenCalledTimes(1)
    })

    it("rejects with fallback Error on tx.onerror when tx.error and req.error are null", async () => {
        const harness = createIdbHarness("ok")

        const pending = runDbTransaction("testStore", "readwrite", () => harness.req, harness.open)
        const outcome = pending.catch((err: unknown) => err)
        await Promise.resolve()
        harness.fireTransaction("error")

        const error = await outcome
        expect(error).toBeInstanceOf(Error)
        expect((error as Error).message).toBe("IndexedDB transaction error")
        expect(harness.close).toHaveBeenCalledTimes(1)
    })

    it("rejects with tx.error on tx.onabort and falls back to Error when errors are null", async () => {
        const withError = createIdbHarness("ok")
        const abortError = new DOMException("Quota exceeded", "QuotaExceededError")
        Object.defineProperty(withError.tx, "error", { value: abortError })

        const pendingWithError = runDbTransaction("testStore", "readwrite", () => withError.req, withError.open)
        const outcomeWithError = pendingWithError.catch((err: unknown) => err)
        await Promise.resolve()
        withError.fireTransaction("abort")

        expect(await outcomeWithError).toBe(abortError)
        expect(withError.close).toHaveBeenCalledTimes(1)

        const withoutError = createIdbHarness("ok")
        const pendingWithoutError = runDbTransaction("testStore", "readwrite", () => withoutError.req, withoutError.open)
        const outcomeWithoutError = pendingWithoutError.catch((err: unknown) => err)
        await Promise.resolve()
        withoutError.fireTransaction("abort")

        const fallback = await outcomeWithoutError
        expect(fallback).toBeInstanceOf(Error)
        expect((fallback as Error).message).toBe("IndexedDB transaction aborted")
        expect(withoutError.close).toHaveBeenCalledTimes(1)
    })

    it("rejects with req.error on req.onerror and falls back to Error when errors are null", async () => {
        const withError = createIdbHarness("ok")
        const reqError = new Error("request failed")
        Object.defineProperty(withError.req, "error", { value: reqError })

        const pendingWithError = runDbTransaction("testStore", "readonly", () => withError.req, withError.open)
        const outcomeWithError = pendingWithError.catch((err: unknown) => err)
        await Promise.resolve()
        withError.fireRequest("error")

        expect(await outcomeWithError).toBe(reqError)
        expect(withError.close).toHaveBeenCalledTimes(1)

        const withoutError = createIdbHarness("ok")
        const pendingWithoutError = runDbTransaction("testStore", "readonly", () => withoutError.req, withoutError.open)
        const outcomeWithoutError = pendingWithoutError.catch((err: unknown) => err)
        await Promise.resolve()
        withoutError.fireRequest("error")

        const fallback = await outcomeWithoutError
        expect(fallback).toBeInstanceOf(Error)
        expect((fallback as Error).message).toBe("IndexedDB request error")
        expect(withoutError.close).toHaveBeenCalledTimes(1)
    })

    it("closes the database when db.transaction throws synchronously", async () => {
        const close = mock(() => {})
        const openThrowingDb = async () =>
            ({
                transaction: () => {
                    throw new DOMException("Store missing", "NotFoundError")
                },
                close,
            }) as unknown as IDBDatabase

        await expect(
            runDbTransaction("missingStore", "readonly", store => store.get("k"), openThrowingDb),
        ).rejects.toMatchObject({ name: "NotFoundError" })
        expect(close).toHaveBeenCalledTimes(1)
    })

    it("closes the database and does not attach tx.oncomplete when execute throws synchronously", async () => {
        const harness = createIdbHarness("ok")
        const syncError = new Error("put threw synchronously")

        await expect(
            runDbTransaction(
                "testStore",
                "readwrite",
                () => {
                    throw syncError
                },
                harness.open,
            ),
        ).rejects.toBe(syncError)

        expect(harness.tx.oncomplete).toBeNull()
        expect(() => harness.fireTransaction("complete")).not.toThrow()
        expect(harness.close).toHaveBeenCalledTimes(1)
    })

    it("rejects immediately and closes the database when AbortSignal is already aborted", async () => {
        const harness = createIdbHarness("ok")
        const controller = new AbortController()
        const reason = new DOMException("Already aborted", "AbortError")
        controller.abort(reason)

        await expect(
            runDbTransaction("testStore", "readwrite", () => harness.req, harness.open, controller.signal),
        ).rejects.toBe(reason)

        expect(harness.transaction).not.toHaveBeenCalled()
        expect(harness.close).toHaveBeenCalledTimes(1)
    })

    it("aborts the pending transaction when AbortSignal fires and removes the listener on settlement", async () => {
        const abortedHarness = createIdbHarness("ok")
        const abortController = new AbortController()

        const pendingAborted = runDbTransaction(
            "testStore",
            "readwrite",
            () => abortedHarness.req,
            abortedHarness.open,
            abortController.signal,
        )
        const abortOutcome = pendingAborted.catch((err: unknown) => err)
        await Promise.resolve()
        abortController.abort()

        expect(await abortOutcome).toBeInstanceOf(Error)
        expect(abortedHarness.abortTx).toHaveBeenCalledTimes(1)
        expect(abortedHarness.close).toHaveBeenCalledTimes(1)

        const settledHarness = createIdbHarness("done")
        const settledController = new AbortController()
        const pendingSettled = runDbTransaction(
            "testStore",
            "readwrite",
            () => settledHarness.req,
            settledHarness.open,
            settledController.signal,
        )
        await Promise.resolve()
        settledHarness.fireTransaction("complete")
        expect(await pendingSettled).toBe("done")

        // Aborting after settlement must not call tx.abort()
        settledController.abort()
        expect(settledHarness.abortTx).not.toHaveBeenCalled()
        expect(settledHarness.close).toHaveBeenCalledTimes(1)
    })
})

interface ControlledDbInstance {
    db: IDBDatabase
    close: ReturnType<typeof mock>
    transaction: ReturnType<typeof mock>
    fireDbEvent: (event: "versionchange" | "close" | "error") => void
}

function createFakeIndexedDb(options?: {
    failFirstTransactionWithInvalidState?: boolean
    blockFirstOpen?: boolean
}) {
    const originalIndexedDb = globalThis.indexedDB
    const instances: ControlledDbInstance[] = []
    let openCalls = 0
    const storeData = new Map<string, unknown>()
    let failedOnce = false

    const createInstance = (): ControlledDbInstance => {
        const close = mock(() => {})
        const transaction = mock((_storeName: string, _mode: IDBTransactionMode) => {
            if (options?.failFirstTransactionWithInvalidState && !failedOnce) {
                failedOnce = true
                throw new DOMException("The database connection is closing.", "InvalidStateError")
            }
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
                        const req = {
                            result: storeData.get(key),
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
                        storeData.set(key, value)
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
            queueMicrotask(() => {
                queueMicrotask(() => {
                    tx.oncomplete?.(new Event("complete"))
                })
            })
            return tx
        })

        const db = {
            objectStoreNames: { contains: () => true },
            onversionchange: null as ((ev: Event) => void) | null,
            onclose: null as ((ev: Event) => void) | null,
            onerror: null as ((ev: Event) => void) | null,
            close,
            transaction,
        } as unknown as IDBDatabase

        const fireDbEvent = (event: "versionchange" | "close" | "error") => {
            const handler = (db as unknown as Record<string, ((ev: Event) => void) | null>)[`on${event}`]
            handler?.call(db, new Event(event))
        }

        const instance = { db, close, transaction, fireDbEvent }
        instances.push(instance)
        return instance
    }

    const fakeIndexedDb = {
        open: () => {
            openCalls++
            const callIndex = openCalls
            const instance = createInstance()
            const req = {
                result: instance.db,
                error: null,
                onblocked: null as ((ev: Event) => void) | null,
                onupgradeneeded: null as ((ev: Event) => void) | null,
                onsuccess: null as ((ev: Event) => void) | null,
                onerror: null as ((ev: Event) => void) | null,
            }
            queueMicrotask(() => {
                if (options?.blockFirstOpen && callIndex === 1) {
                    req.onblocked?.(new Event("blocked"))
                } else {
                    req.onsuccess?.(new Event("success"))
                }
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
        instances,
        storeData,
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

describe("openDb shared connection lifecycle and recovery", () => {
    afterEach(() => {
        resetDbConnection()
    })

    it("caches and reuses one shared IDBDatabase handle across runDbTransaction calls without closing it", async () => {
        const fake = createFakeIndexedDb()
        try {
            await runDbTransaction("kanjiData", "readwrite", store => store.put("val-1", "k1"))
            const val = await runDbTransaction<string>("kanjiData", "readonly", store => store.get("k1"))

            expect(val).toBe("val-1")
            expect(fake.openCalls).toBe(1)
            expect(fake.instances).toHaveLength(1)
            expect(fake.instances[0]!.close).not.toHaveBeenCalled()
        } finally {
            fake.restore()
        }
    })

    it("closes the cached handle on onversionchange and opens a fresh connection on the next operation", async () => {
        const fake = createFakeIndexedDb()
        try {
            await runDbTransaction("kanjiData", "readwrite", store => store.put("v1", "k1"))
            expect(fake.openCalls).toBe(1)

            fake.instances[0]!.fireDbEvent("versionchange")
            expect(fake.instances[0]!.close).toHaveBeenCalledTimes(1)

            const result = await runDbTransaction<string>("kanjiData", "readonly", store => store.get("k1"))
            expect(result).toBe("v1")
            expect(fake.openCalls).toBe(2)
            expect(fake.instances[1]!.close).not.toHaveBeenCalled()
        } finally {
            fake.restore()
        }
    })

    it("clears the cached handle on unexpected onclose and transparently opens a replacement", async () => {
        const fake = createFakeIndexedDb()
        try {
            await runDbTransaction("kanjiData", "readwrite", store => store.put("v2", "k2"))
            expect(fake.openCalls).toBe(1)

            fake.instances[0]!.fireDbEvent("close")
            expect(await runDbTransaction<string>("kanjiData", "readonly", store => store.get("k2"))).toBe("v2")
            expect(fake.openCalls).toBe(2)
        } finally {
            fake.restore()
        }
    })

    it("keeps the shared handle when a request or transaction error bubbles to the database", async () => {
        const fake = createFakeIndexedDb()
        try {
            await runDbTransaction("kanjiData", "readwrite", store => store.put("v4", "k4"))
            expect(fake.openCalls).toBe(1)

            fake.instances[0]!.fireDbEvent("error")
            expect(await runDbTransaction<string>("kanjiData", "readonly", store => store.get("k4"))).toBe("v4")
            expect(fake.openCalls).toBe(1)
            expect(fake.instances[0]!.close).not.toHaveBeenCalled()
        } finally {
            fake.restore()
        }
    })

    it("clears the cached handle on onblocked so a subsequent open succeeds", async () => {
        const fake = createFakeIndexedDb({ blockFirstOpen: true })
        try {
            await expect(openDb()).rejects.toThrow("IndexedDB upgrade blocked by another tab")
            expect(fake.openCalls).toBe(1)

            const db = await openDb()
            expect(db).toBe(fake.instances[1]!.db)
            expect(fake.openCalls).toBe(2)
        } finally {
            fake.restore()
        }
    })

    it("retries once with a fresh connection when db.transaction throws InvalidStateError on a stale cached handle", async () => {
        const fake = createFakeIndexedDb({ failFirstTransactionWithInvalidState: true })
        try {
            const db1 = await openDb()
            expect(fake.openCalls).toBe(1)

            await runDbTransaction("kanjiData", "readwrite", store => store.put("recovered", "k3"))
            expect(fake.openCalls).toBe(2)
            expect(fake.instances[0]!.db).toBe(db1)
            expect(fake.instances[0]!.close).toHaveBeenCalledTimes(1)
            expect(fake.instances[1]!.close).not.toHaveBeenCalled()
            expect(fake.storeData.get("k3")).toBe("recovered")
        } finally {
            fake.restore()
        }
    })
})

describe("runDbBatchTransaction", () => {
    it("executes multiple requests in one transaction and resolves only on tx.oncomplete", async () => {
        const reqs = [
            { result: "a", error: null, onsuccess: null, onerror: null } as unknown as IDBRequest<string>,
            { result: "b", error: null, onsuccess: null, onerror: null } as unknown as IDBRequest<string>,
        ]
        let getIndex = 0
        const store = {
            get: mock(() => reqs[getIndex++]!),
        } as unknown as IDBObjectStore
        const tx = {
            objectStore: () => store,
            abort: mock(() => {
                tx.onabort?.(new Event("abort"))
            }),
            error: null,
            oncomplete: null as ((ev: Event) => void) | null,
            onerror: null as ((ev: Event) => void) | null,
            onabort: null as ((ev: Event) => void) | null,
        } as unknown as IDBTransaction
        const transaction = mock(() => tx)
        const close = mock(() => {})
        const open = async () => ({ transaction, close }) as unknown as IDBDatabase

        let settled = false
        const pending = runDbBatchTransaction<string>(
            "kanjiData",
            "readonly",
            s => [s.get("k1"), s.get("k2")],
            open,
        ).then(res => {
            settled = true
            return res
        })

        await Promise.resolve()
        expect(settled).toBe(false)
        expect(transaction).toHaveBeenCalledTimes(1)

        tx.oncomplete?.(new Event("complete"))
        expect(await pending).toEqual(["a", "b"])
        expect(close).toHaveBeenCalledTimes(1)
    })

    it("aborts the batched transaction when AbortSignal fires", async () => {
        const harness = createIdbHarness("ok")
        const controller = new AbortController()

        const pending = runDbBatchTransaction(
            "kanjiData",
            "readwrite",
            store => [store.put("v1", "k1"), store.put("v2", "k2")],
            harness.open,
            controller.signal,
        )
        const outcome = pending.catch((err: unknown) => err)
        await Promise.resolve()
        controller.abort()

        expect(await outcome).toBeInstanceOf(Error)
        expect(harness.abortTx).toHaveBeenCalledTimes(1)
        expect(harness.close).toHaveBeenCalledTimes(1)
    })
})
