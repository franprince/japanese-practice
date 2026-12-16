/** IndexedDB operations complete only when the whole transaction is durable. */
import { openDb, runDbTransaction, STORE_WORDSETS } from "@/lib/core/db"
import type { DatasetLanguage, WordsetStorage } from "./contracts"
import { WordsetError } from "./errors"
import { getWordsetCacheKey } from "./policy"

// A successful request only queues a result; durability requires transaction completion.
export async function cacheTransaction(
  lang: DatasetLanguage, mode: IDBTransactionMode,
  request: (store: IDBObjectStore, key: string) => IDBRequest,
  open: () => Promise<IDBDatabase> = openDb,
  signal?: AbortSignal,
): Promise<unknown> {
  try {
    return await runDbTransaction(
      STORE_WORDSETS,
      mode,
      store => request(store, getWordsetCacheKey(lang)),
      open,
      signal,
    )
  } catch (error) {
    throw error instanceof WordsetError ? error : new WordsetError("storage", error)
  }
}
export const indexedDbStorage: WordsetStorage = {
  read: lang => cacheTransaction(lang, "readonly", (store, key) => store.get(key)),
  write: async (lang, data, signal) => { await cacheTransaction(lang, "readwrite", (store, key) => store.put(data, key), openDb, signal) },
  remove: async lang => { await cacheTransaction(lang, "readwrite", (store, key) => store.delete(key)) },
}
