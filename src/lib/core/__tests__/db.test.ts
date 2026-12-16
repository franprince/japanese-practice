import { describe, expect, it, mock } from "bun:test"
import { runDbTransaction } from "../db"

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
