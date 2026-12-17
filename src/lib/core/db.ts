const DB_NAME = "kana-words"
const DB_VERSION = 3
export const STORE_KANJI = "kanjiData"
export const STORE_WORDSETS = "wordSets"

let dbPromise: Promise<IDBDatabase> | null = null

function isInvalidStateError(error: unknown): boolean {
    return (
        (error instanceof Error && error.name === "InvalidStateError") ||
        (typeof error === "object" &&
            error !== null &&
            "name" in error &&
            (error as { name?: unknown }).name === "InvalidStateError")
    )
}

export function resetDbConnection(): void {
    const current = dbPromise
    dbPromise = null
    if (current) {
        void current
            .then(db => {
                try {
                    db.close()
                } catch {
                    // Ignore errors closing an already-closed handle.
                }
            })
            .catch(() => {})
    }
}

export const openDb = (): Promise<IDBDatabase> => {
    if (dbPromise) return dbPromise
    if (typeof indexedDB === "undefined") {
        return Promise.reject(new Error("IndexedDB not available"))
    }

    let req: IDBOpenDBRequest
    try {
        req = indexedDB.open(DB_NAME, DB_VERSION)
    } catch (error) {
        return Promise.reject(error)
    }

    const promise = new Promise<IDBDatabase>((resolve, reject) => {
        const clearIfCurrent = () => {
            if (dbPromise === promise) dbPromise = null
        }

        let blocked = false
        req.onblocked = () => {
            blocked = true
            clearIfCurrent()
            reject(new Error("IndexedDB upgrade blocked by another tab"))
        }
        req.onupgradeneeded = () => {
            const db = req.result

            if (!db.objectStoreNames.contains(STORE_KANJI)) {
                db.createObjectStore(STORE_KANJI)
            }

            if (!db.objectStoreNames.contains(STORE_WORDSETS)) {
                db.createObjectStore(STORE_WORDSETS)
            }
        }
        req.onsuccess = () => {
            const db = req.result
            if (blocked) {
                clearIfCurrent()
                db.close()
                return
            }
            db.onversionchange = () => {
                clearIfCurrent()
                db.close()
            }
            db.onclose = () => {
                clearIfCurrent()
            }
            db.onerror = () => {
                clearIfCurrent()
            }
            resolve(db)
        }
        req.onerror = () => {
            clearIfCurrent()
            reject(req.error ?? new Error("Failed to open IndexedDB"))
        }
    })

    dbPromise = promise
    return promise
}

export async function runDbBatchTransaction<T>(
    storeName: string,
    mode: IDBTransactionMode,
    execute: (store: IDBObjectStore) => IDBRequest<T>[],
    openDatabase: () => Promise<IDBDatabase> = openDb,
    signal?: AbortSignal,
): Promise<T[]> {
    const isShared = openDatabase === openDb
    let retried = false

    while (true) {
        const openedPromise = openDatabase()
        const db = await openedPromise
        let shouldClose = !isShared

        try {
            signal?.throwIfAborted()

            let tx: IDBTransaction
            try {
                tx = db.transaction(storeName, mode)
            } catch (error) {
                if (isShared && !retried && isInvalidStateError(error)) {
                    retried = true
                    if (dbPromise === openedPromise) dbPromise = null
                    shouldClose = true
                    continue
                }
                throw error
            }

            const store = tx.objectStore(storeName)
            // Execute before attaching handlers so a synchronous throw cannot
            // leave tx.oncomplete reading uninitialized requests.
            const requests = execute(store)

            return await new Promise<T[]>((resolve, reject) => {
                let settled = false
                const abort = () => tx.abort()
                const cleanup = () => signal?.removeEventListener("abort", abort)
                const settle = (fn: () => void) => {
                    if (settled) return
                    settled = true
                    cleanup()
                    fn()
                }
                const firstRequestError = () => requests.find(req => req.error)?.error

                tx.oncomplete = () => {
                    settle(() => resolve(requests.map(req => req.result)))
                }
                tx.onerror = () => {
                    settle(() =>
                        reject(tx.error ?? firstRequestError() ?? new Error("IndexedDB transaction error")),
                    )
                }
                tx.onabort = () => {
                    settle(() =>
                        reject(tx.error ?? firstRequestError() ?? new Error("IndexedDB transaction aborted")),
                    )
                }
                for (const req of requests) {
                    req.onerror = () => {
                        settle(() => reject(req.error ?? tx.error ?? new Error("IndexedDB request error")))
                    }
                }
                signal?.addEventListener("abort", abort, { once: true })
            })
        } finally {
            if (shouldClose) {
                try {
                    db.close()
                } catch {
                    // Ignore errors closing an already-closed handle.
                }
            }
        }
    }
}

export async function runDbTransaction<T>(
    storeName: string,
    mode: IDBTransactionMode,
    execute: (store: IDBObjectStore) => IDBRequest<T>,
    openDatabase: () => Promise<IDBDatabase> = openDb,
    signal?: AbortSignal,
): Promise<T> {
    const [result] = await runDbBatchTransaction(
        storeName,
        mode,
        store => [execute(store)],
        openDatabase,
        signal,
    )
    return result as T
}
