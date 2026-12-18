/** IndexedDB operations complete only when the whole transaction is durable. */
import { openDb, runDbTransaction, STORE_WORDSETS } from "@/lib/core/db"
import {
  COMPACT_WORDSET_BINARY_FORMAT,
  decodeBinaryWordset,
  encodeBinaryWordset,
  type TransferWordSets,
} from "./compact"
import type { DatasetLanguage, StoredWordsetEnvelope, WordsetStorage, WordSets } from "./contracts"
import { WordsetError } from "./errors"
import { getWordsetCacheKey } from "./policy"
import { validateWordset, validateWordsetForTransfer } from "./validation"

export const STORED_WORDSET_FORMAT = COMPACT_WORDSET_BINARY_FORMAT
export const LEGACY_STORED_WORDSET_FORMAT = "compact-v1-bytes" as const

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const isUint8Array = (value: unknown): value is Uint8Array =>
  value instanceof Uint8Array ||
  (ArrayBuffer.isView(value) && Object.prototype.toString.call(value) === "[object Uint8Array]")

export const isStoredWordsetEnvelope = (value: unknown): value is StoredWordsetEnvelope =>
  isRecord(value) &&
  (value.format === STORED_WORDSET_FORMAT || value.format === LEGACY_STORED_WORDSET_FORMAT)

export const hasValidEnvelopeShape = (value: unknown): value is StoredWordsetEnvelope =>
  isStoredWordsetEnvelope(value) &&
  Number.isSafeInteger(value.version) &&
  Number(value.version) > 0 &&
  (value.assetChecksum === undefined ||
    (typeof value.assetChecksum === "string" && /^[a-f0-9]{64}$/.test(value.assetChecksum))) &&
  isUint8Array(value.bytes) &&
  value.bytes.byteLength > 0

export function createWordsetEnvelope(data: TransferWordSets, bytes?: Uint8Array): StoredWordsetEnvelope {
  const payloadBytes = bytes ?? encodeBinaryWordset(data)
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

function decodeLegacyWordsetEnvelopeWith<T extends TransferWordSets>(
  value: StoredWordsetEnvelope,
  validate: (parsed: unknown) => T,
): T {
  let parsed: unknown
  try {
    parsed = JSON.parse(new TextDecoder().decode(value.bytes))
  } catch (error) {
    throw new WordsetError("validation", error)
  }
  const decoded = validate(parsed)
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

export function decodeWordsetEnvelope(value: unknown): WordSets {
  if (!hasValidEnvelopeShape(value)) {
    throw new WordsetError("validation")
  }
  if (value.format === STORED_WORDSET_FORMAT) {
    return decodeBinaryWordset(value.bytes, {
      version: value.version,
      assetChecksum: value.assetChecksum,
    })
  }
  return decodeLegacyWordsetEnvelopeWith(value, validateWordset)
}

export function decodeWordsetEnvelopeForTransfer(value: unknown): TransferWordSets {
  if (!hasValidEnvelopeShape(value)) {
    throw new WordsetError("validation")
  }
  if (value.format === STORED_WORDSET_FORMAT) {
    return decodeBinaryWordset(value.bytes, {
      version: value.version,
      assetChecksum: value.assetChecksum,
    })
  }
  return decodeLegacyWordsetEnvelopeWith(value, validateWordsetForTransfer)
}

export function decodeWordsetEnvelopeToBinary(value: unknown): Uint8Array {
  if (!hasValidEnvelopeShape(value)) {
    throw new WordsetError("validation")
  }
  if (value.format === STORED_WORDSET_FORMAT) {
    // Validate binary header/bounds before returning bytes.
    decodeBinaryWordset(value.bytes, {
      version: value.version,
      assetChecksum: value.assetChecksum,
    })
    return value.bytes
  }
  const decoded = decodeLegacyWordsetEnvelopeWith(value, validateWordsetForTransfer)
  return encodeBinaryWordset(decoded)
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

function decodeDownloadedBytesWith<T extends TransferWordSets>(
  bytes: Uint8Array,
  metadata: { version: number; checksum: string },
  validate: (parsed: unknown) => T,
): { data: T; envelope: StoredWordsetEnvelope } {
  let parsed: unknown
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes))
  } catch (error) {
    throw new WordsetError("parse", error)
  }
  const data = validate(parsed)
  if (data.version !== metadata.version) {
    throw new WordsetError("validation")
  }
  data.assetChecksum = metadata.checksum
  const envelope = createWordsetEnvelope(data)
  return { data, envelope }
}

export function decodeDownloadedBytesToBinary(
  bytes: Uint8Array,
  metadata: { version: number; checksum: string },
): StoredWordsetEnvelope {
  let parsed: unknown
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes))
  } catch (error) {
    throw new WordsetError("parse", error)
  }
  const data = validateWordsetForTransfer(parsed)
  if (data.version !== metadata.version) {
    throw new WordsetError("validation")
  }
  data.assetChecksum = metadata.checksum
  return createWordsetEnvelope(data)
}

export function decodeDownloadedBytesSync(
  bytes: Uint8Array,
  metadata: { version: number; checksum: string },
): { data: WordSets; envelope: StoredWordsetEnvelope } {
  return decodeDownloadedBytesWith(bytes, metadata, validateWordset)
}

export function decodeDownloadedBytesForTransfer(
  bytes: Uint8Array,
  metadata: { version: number; checksum: string },
): { data: TransferWordSets; envelope: StoredWordsetEnvelope } {
  return decodeDownloadedBytesWith(bytes, metadata, validateWordsetForTransfer)
}
