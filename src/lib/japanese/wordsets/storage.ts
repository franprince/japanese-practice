/** IndexedDB operations complete only when the whole transaction is durable. */
import { openDb, runDbTransaction, STORE_WORDSETS } from "@/lib/core/db"
import { encodeCompactWordset, isCompactWordset } from "./compact"
import type { DatasetLanguage, StoredWordsetEnvelope, WordsetStorage, WordSets } from "./contracts"
import { WordsetError } from "./errors"
import { getWordsetCacheKey } from "./policy"
import { validateWordset } from "./validation"

export const STORED_WORDSET_FORMAT = "compact-v1-bytes" as const

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const isUint8Array = (value: unknown): value is Uint8Array =>
  value instanceof Uint8Array ||
  (ArrayBuffer.isView(value) && Object.prototype.toString.call(value) === "[object Uint8Array]")

export const isStoredWordsetEnvelope = (value: unknown): value is StoredWordsetEnvelope =>
  isRecord(value) && value.format === STORED_WORDSET_FORMAT

export const hasValidEnvelopeShape = (value: unknown): value is StoredWordsetEnvelope =>
  isStoredWordsetEnvelope(value) &&
  Number.isSafeInteger(value.version) &&
  Number(value.version) > 0 &&
  (value.assetChecksum === undefined ||
    (typeof value.assetChecksum === "string" && /^[a-f0-9]{64}$/.test(value.assetChecksum))) &&
  isUint8Array(value.bytes) &&
  value.bytes.byteLength > 0

export function createWordsetEnvelope(data: WordSets, bytes?: Uint8Array): StoredWordsetEnvelope {
  const payloadBytes = bytes ?? new TextEncoder().encode(JSON.stringify(encodeCompactWordset(data)))
  const envelope: StoredWordsetEnvelope = {
    format: STORED_WORDSET_FORMAT,
    version: data.version,
    bytes: payloadBytes,
  }
  if (data.assetChecksum !== undefined) {
    envelope.assetChecksum = data.assetChecksum
  }
  return envelope
}

export function decodeWordsetEnvelope(value: unknown): WordSets {
  if (!hasValidEnvelopeShape(value)) {
    throw new WordsetError("validation")
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(new TextDecoder().decode(value.bytes))
  } catch (error) {
    throw new WordsetError("validation", error)
  }
  const decoded = validateWordset(parsed)
  if (decoded.version !== value.version) {
    throw new WordsetError("validation")
  }
  if (value.assetChecksum !== undefined) {
    if (decoded.assetChecksum !== undefined && decoded.assetChecksum !== value.assetChecksum) {
      throw new WordsetError("validation")
    }
    decoded.assetChecksum = value.assetChecksum
  }
  return decoded
}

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
  write: async (lang, data, signal) => {
    const record = isStoredWordsetEnvelope(data) ? data : createWordsetEnvelope(data)
    await cacheTransaction(lang, "readwrite", (store, key) => store.put(record, key), openDb, signal)
  },
  remove: async lang => { await cacheTransaction(lang, "readwrite", (store, key) => store.delete(key)) },
}

export function decodeDownloadedBytesSync(
  bytes: Uint8Array,
  metadata: { version: number; checksum: string },
): { data: WordSets; envelope: StoredWordsetEnvelope } {
  let parsed: unknown
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes))
  } catch (error) {
    throw new WordsetError("parse", error)
  }
  const data = validateWordset(parsed)
  if (data.version !== metadata.version) {
    throw new WordsetError("validation")
  }
  const wordset = data
  wordset.assetChecksum = metadata.checksum
  const envelope = isCompactWordset(parsed)
    ? createWordsetEnvelope(wordset, bytes)
    : createWordsetEnvelope(wordset)
  return { data: wordset, envelope }
}
