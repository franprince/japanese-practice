export const DB_NAME = "kana-words"
export const DB_VERSION = 3
export const STORE_KANJI = "kanjiData"
export const STORE_WORDSETS = "wordSets"

export const openDb = (): Promise<IDBDatabase> =>
    new Promise((resolve, reject) => {
        if (typeof indexedDB === "undefined") {
            reject(new Error("IndexedDB not available"))
            return
        }
        const req = indexedDB.open(DB_NAME, DB_VERSION)
        let blocked = false
        req.onblocked = () => {
            blocked = true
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
            if (blocked) { req.result.close(); return }
            req.result.onversionchange = () => req.result.close()
            resolve(req.result)
        }
        req.onerror = () => reject(req.error)
    })

export async function runDbTransaction<T>(
    storeName: string,
    mode: IDBTransactionMode,
    execute: (store: IDBObjectStore) => IDBRequest<T>,
    openDatabase: () => Promise<IDBDatabase> = openDb,
    signal?: AbortSignal,
): Promise<T> {
    const db = await openDatabase()
    try {
        signal?.throwIfAborted()
        return await new Promise<T>((resolve, reject) => {
            const tx = db.transaction(storeName, mode)
            const store = tx.objectStore(storeName)
            // Execute before attaching handlers so a synchronous throw cannot
            // leave tx.oncomplete reading an uninitialized request.
            const req = execute(store)
            const abort = () => tx.abort()
            const cleanup = () => signal?.removeEventListener("abort", abort)

            tx.oncomplete = () => {
                cleanup()
                resolve(req.result)
            }
            tx.onerror = () => {
                cleanup()
                reject(tx.error ?? req.error ?? new Error("IndexedDB transaction error"))
            }
            tx.onabort = () => {
                cleanup()
                reject(tx.error ?? req.error ?? new Error("IndexedDB transaction aborted"))
            }
            req.onerror = () => {
                cleanup()
                reject(req.error ?? tx.error ?? new Error("IndexedDB request error"))
            }
            signal?.addEventListener("abort", abort, { once: true })
        })
    } finally {
        db.close()
    }
}
