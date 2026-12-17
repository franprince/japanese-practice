import * as fflate from 'fflate'
import type { IpadicFeatures, Tokenizer as KuromojiTokenizer } from 'kuromoji'
import Tokenizer from 'kuromoji/src/Tokenizer'
import DictionaryLoader from 'kuromoji/src/loader/DictionaryLoader'

export const DICT_CACHE_DB_NAME = 'kuromoji-dict-cache'
export const DICT_CACHE_DB_VERSION = 1
export const DICT_CACHE_STORE_NAME = 'dictionaries'
// Derived from the bundled kuromoji IPADIC package version; bump when dictionary assets change.
export const DICT_CACHE_VERSION = 'kuromoji-0.1.2'

const GZIP_MAGIC_0 = 0x1f
const GZIP_MAGIC_1 = 0x8b

export interface DictionaryLoaderOptions {
  version?: string
  fetchImpl?: typeof fetch
  openDatabase?: () => Promise<IDBDatabase>
  decompressionStreamCtor?: typeof DecompressionStream | undefined
  gunzipFallback?: (data: Uint8Array) => Uint8Array
  /** Called once all asynchronous IndexedDB cache writes for this load have settled. */
  onWritesSettled?: (promise: Promise<void>) => void
}

export function cacheKeyFor(version: string, filename: string): string {
  return `${version}:${filename}`
}

export function extractFilename(url: string): string {
  try {
    const parsed = new URL(url)
    const segment = parsed.pathname.split('/').pop()
    if (segment) return segment
  } catch {
    /* fall through to simple split */
  }
  return url.split('/').pop() || url
}

function normalizeUrl(url: string): string {
  // Node/Bun's built-in path.join collapses "http://" into "http:/" inside DictionaryLoader.
  return url.replace(/^(https?:)\/(?!\/)/i, '$1//')
}

function toExactArrayBuffer(view: Uint8Array): ArrayBuffer {
  if (
    view.buffer instanceof ArrayBuffer &&
    view.byteOffset === 0 &&
    view.byteLength === view.buffer.byteLength
  ) {
    return view.buffer
  }
  const copy = new Uint8Array(view.byteLength)
  copy.set(view)
  return copy.buffer
}

function concatChunks(chunks: Uint8Array[], totalLength: number): ArrayBuffer {
  if (chunks.length === 1) {
    return toExactArrayBuffer(chunks[0]!)
  }
  const out = new Uint8Array(totalLength)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.byteLength
  }
  return out.buffer
}

function hasGzipMagic(chunks: Uint8Array[]): boolean {
  let byte0: number | undefined
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.byteLength; i++) {
      if (byte0 === undefined) {
        byte0 = chunk[i]
      } else {
        return byte0 === GZIP_MAGIC_0 && chunk[i] === GZIP_MAGIC_1
      }
    }
  }
  return false
}

export function openDictDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB not available'))
      return
    }
    let req: IDBOpenDBRequest
    try {
      req = indexedDB.open(DICT_CACHE_DB_NAME, DICT_CACHE_DB_VERSION)
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)))
      return
    }
    let blocked = false
    req.onblocked = () => {
      blocked = true
      reject(new Error('IndexedDB upgrade blocked by another tab'))
    }
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(DICT_CACHE_STORE_NAME)) {
        db.createObjectStore(DICT_CACHE_STORE_NAME)
      }
    }
    req.onsuccess = () => {
      if (blocked) {
        req.result.close()
        return
      }
      req.result.onversionchange = () => req.result.close()
      resolve(req.result)
    }
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'))
  })
}

function runStoreRequest<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  execute: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(DICT_CACHE_STORE_NAME, mode)
    const store = tx.objectStore(DICT_CACHE_STORE_NAME)
    // Execute before attaching handlers so a synchronous throw cannot leave tx.oncomplete reading an uninitialized request.
    const req = execute(store)
    tx.oncomplete = () => resolve(req.result)
    tx.onerror = () => reject(tx.error ?? req.error ?? new Error('IndexedDB transaction error'))
    tx.onabort = () => reject(tx.error ?? req.error ?? new Error('IndexedDB transaction aborted'))
    req.onerror = () => reject(req.error ?? tx.error ?? new Error('IndexedDB request error'))
  })
}

class DictCacheSession {
  private dbPromise: Promise<IDBDatabase | null> | undefined
  private purgePromise: Promise<void> | undefined
  private pendingWrites: Promise<void>[] = []
  private closed = false

  constructor(
    private readonly version: string,
    private readonly openDatabase: () => Promise<IDBDatabase>,
  ) {}

  private getDb(): Promise<IDBDatabase | null> {
    if (this.closed) return Promise.resolve(null)
    this.dbPromise ??= this.openDatabase()
      .then((db) => {
        if (this.closed) {
          db.close()
          return null
        }
        return db
      })
      .catch(() => null)
    return this.dbPromise
  }

  async read(filename: string): Promise<ArrayBuffer | undefined> {
    const db = await this.getDb()
    if (!db) return undefined
    try {
      const result = await runStoreRequest<unknown>(db, 'readonly', (store) =>
        store.get(cacheKeyFor(this.version, filename)),
      )
      if (result instanceof ArrayBuffer && result.byteLength > 0) {
        return result
      }
      if (ArrayBuffer.isView(result) && result.byteLength > 0) {
        return toExactArrayBuffer(new Uint8Array(result.buffer, result.byteOffset, result.byteLength))
      }
      return undefined
    } catch {
      return undefined
    }
  }

  private ensureObsoletePurged(db: IDBDatabase): Promise<void> {
    this.purgePromise ??= (async () => {
      try {
        const prefix = `${this.version}:`
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(DICT_CACHE_STORE_NAME, 'readwrite')
          const store = tx.objectStore(DICT_CACHE_STORE_NAME)
          if (typeof store.getAllKeys !== 'function') {
            resolve()
            return
          }
          const req = store.getAllKeys()
          req.onsuccess = () => {
            for (const key of req.result) {
              if (typeof key === 'string' && !key.startsWith(prefix)) {
                store.delete(key)
              }
            }
          }
          tx.oncomplete = () => resolve()
          tx.onerror = () => reject(tx.error ?? req.error ?? new Error('IndexedDB purge error'))
          tx.onabort = () => reject(tx.error ?? req.error ?? new Error('IndexedDB purge aborted'))
          req.onerror = () => reject(req.error ?? tx.error ?? new Error('IndexedDB getAllKeys error'))
        })
      } catch {
        /* ignore purge errors */
      }
    })()
    return this.purgePromise
  }

  scheduleWrite(filename: string, buffer: ArrayBuffer): void {
    const task = (async () => {
      const db = await this.getDb()
      if (!db) return
      await this.ensureObsoletePurged(db)
      try {
        await runStoreRequest(db, 'readwrite', (store) =>
          store.put(buffer, cacheKeyFor(this.version, filename)),
        )
      } catch {
        /* ignore QuotaExceededError or other storage failures */
      }
    })()
    this.pendingWrites.push(task)
  }

  async flushAndClose(): Promise<void> {
    await Promise.allSettled(this.pendingWrites)
    this.closed = true
    if (this.dbPromise) {
      const db = await this.dbPromise.catch(() => null)
      try {
        db?.close()
      } catch {
        /* already closed */
      }
    }
  }
}

async function decompressResponse(
  response: Response,
  decompressionStreamCtor: typeof DecompressionStream | undefined,
  gunzipFallback: (data: Uint8Array) => Uint8Array,
): Promise<{ buffer: ArrayBuffer; gunzipped: boolean }> {
  if (response.body && typeof decompressionStreamCtor === 'function') {
    const reader = response.body.getReader()
    const prefixChunks: Uint8Array[] = []
    let prefixBytes = 0
    let done = false

    while (prefixBytes < 2) {
      const next = await reader.read()
      if (next.done) {
        done = true
        break
      }
      if (next.value && next.value.byteLength > 0) {
        prefixChunks.push(next.value)
        prefixBytes += next.value.byteLength
      }
    }

    if (!hasGzipMagic(prefixChunks)) {
      const allChunks = [...prefixChunks]
      let totalBytes = prefixBytes
      while (!done) {
        const next = await reader.read()
        if (next.done) break
        if (next.value && next.value.byteLength > 0) {
          allChunks.push(next.value)
          totalBytes += next.value.byteLength
        }
      }
      return { buffer: concatChunks(allChunks, totalBytes), gunzipped: false }
    }

    let prefixIndex = 0
    const rawStream = new ReadableStream<Uint8Array<ArrayBuffer>>({
      async pull(controller) {
        if (prefixIndex < prefixChunks.length) {
          const chunk = prefixChunks[prefixIndex++]!
          controller.enqueue(chunk as Uint8Array<ArrayBuffer>)
          return
        }
        if (done) {
          controller.close()
          return
        }
        const next = await reader.read()
        if (next.done) {
          done = true
          controller.close()
          return
        }
        if (next.value && next.value.byteLength > 0) {
          controller.enqueue(next.value as Uint8Array<ArrayBuffer>)
        }
      },
      cancel(reason) {
        return reader.cancel(reason)
      },
    })

    const decompressedStream = rawStream.pipeThrough(new decompressionStreamCtor('gzip'))
    return { buffer: await new Response(decompressedStream).arrayBuffer(), gunzipped: true }
  }

  const rawBuffer = await response.arrayBuffer()
  const bytes = new Uint8Array(rawBuffer)
  if (bytes.byteLength < 2 || bytes[0] !== GZIP_MAGIC_0 || bytes[1] !== GZIP_MAGIC_1) {
    return { buffer: rawBuffer, gunzipped: false }
  }

  if (typeof decompressionStreamCtor === 'function') {
    const stream = new Blob([bytes]).stream().pipeThrough(new decompressionStreamCtor('gzip'))
    return { buffer: await new Response(stream).arrayBuffer(), gunzipped: true }
  }

  return { buffer: toExactArrayBuffer(gunzipFallback(bytes)), gunzipped: true }
}

export async function loadDictionaryArrayBuffer(
  rawUrl: string,
  options: DictionaryLoaderOptions = {},
): Promise<ArrayBuffer> {
  const version = options.version ?? DICT_CACHE_VERSION
  const fetchImpl = options.fetchImpl ?? fetch
  const openDatabase = options.openDatabase ?? openDictDb
  const decompressionStreamCtor =
    'decompressionStreamCtor' in options
      ? options.decompressionStreamCtor
      : typeof DecompressionStream === 'function'
        ? DecompressionStream
        : undefined
  const gunzipFallback = options.gunzipFallback ?? fflate.gunzipSync

  const cache = new DictCacheSession(version, openDatabase)
  try {
    return await loadBufferWithSession(
      rawUrl,
      cache,
      fetchImpl,
      decompressionStreamCtor,
      gunzipFallback,
    )
  } finally {
    const settled = cache.flushAndClose()
    options.onWritesSettled?.(settled)
  }
}

async function loadBufferWithSession(
  rawUrl: string,
  cache: DictCacheSession,
  fetchImpl: typeof fetch,
  decompressionStreamCtor: typeof DecompressionStream | undefined,
  gunzipFallback: (data: Uint8Array) => Uint8Array,
): Promise<ArrayBuffer> {
  const url = normalizeUrl(rawUrl)
  const filename = extractFilename(url)

  const cached = await cache.read(filename)
  if (cached) return cached

  const response = await fetchImpl(url)
  if (!response.ok) {
    throw new Error(`Failed to fetch dictionary ${filename}: HTTP ${response.status} ${response.statusText}`.trim())
  }

  const { buffer, gunzipped } = await decompressResponse(response, decompressionStreamCtor, gunzipFallback)
  // Only gzip output is checksum-verified; caching an unverified body (e.g. an HTML page served with 200) would break every later load.
  if (gunzipped) cache.scheduleWrite(filename, buffer)
  return buffer
}

export function buildBrowserTokenizer(
  dicPath: string,
  options: DictionaryLoaderOptions = {},
): Promise<KuromojiTokenizer<IpadicFeatures>> {
  const version = options.version ?? DICT_CACHE_VERSION
  const fetchImpl = options.fetchImpl ?? fetch
  const openDatabase = options.openDatabase ?? openDictDb
  const decompressionStreamCtor =
    'decompressionStreamCtor' in options
      ? options.decompressionStreamCtor
      : typeof DecompressionStream === 'function'
        ? DecompressionStream
        : undefined
  const gunzipFallback = options.gunzipFallback ?? fflate.gunzipSync

  const cache = new DictCacheSession(version, openDatabase)

  return new Promise<KuromojiTokenizer<IpadicFeatures>>((resolve, reject) => {
    let finished = false
    const finish = (err: unknown, build?: () => KuromojiTokenizer<IpadicFeatures>) => {
      if (finished) return
      finished = true
      const settled = cache.flushAndClose()
      options.onWritesSettled?.(settled)
      if (err || !build) {
        reject(err)
        return
      }
      try {
        resolve(build())
      } catch (buildErr) {
        reject(buildErr)
      }
    }
    const loader = new DictionaryLoader(dicPath)
    // DictionaryLoader.prototype.load detaches this.loadArrayBuffer, so avoid relying on `this`.
    loader.loadArrayBuffer = (url, callback) => {
      // kuromoji parses the buffer inside the callback; a throw there (e.g. a misaligned typed array)
      // would otherwise become an unhandled rejection and leave the build pending forever.
      loadBufferWithSession(url, cache, fetchImpl, decompressionStreamCtor, gunzipFallback)
        .then(
          (buffer) => callback(null, buffer),
          (err) => callback(err),
        )
        .catch((err) => finish(err))
    }
    loader.load((err, dic) => finish(err, () => new Tokenizer(dic)))
  })
}
