import { afterEach, describe, expect, it } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { TransformStream as WebTransformStream } from 'node:stream/web'
import { createGunzip, gzipSync } from 'node:zlib'
import * as fflate from 'fflate'
import kuromoji, { type IpadicFeatures, type Tokenizer } from 'kuromoji'
import kuromojiPkg from 'kuromoji/package.json'
import {
  buildBrowserTokenizer,
  cacheKeyFor,
  DICT_CACHE_STORE_NAME,
  DICT_CACHE_VERSION,
  loadDictionaryArrayBuffer,
  openDictDb,
} from '../lib/dictionary-loader'
import { vi } from './vi'

function createTrackedDecompressionStream() {
  let calls = 0
  const NativeCtor = typeof DecompressionStream === 'function' ? DecompressionStream : undefined

  class TrackedDecompressionStream {
    readonly readable: ReadableStream<Uint8Array>
    readonly writable: WritableStream<BufferSource>

    constructor(format: CompressionFormat) {
      calls++
      if (NativeCtor) {
        const inner = new NativeCtor(format)
        this.readable = inner.readable
        this.writable = inner.writable
        return
      }
      if (format !== 'gzip') {
        throw new Error(`Unsupported compression format: ${format}`)
      }
      const gunzip = createGunzip()
      const transform = new WebTransformStream<BufferSource, Uint8Array>({
        start(controller) {
          gunzip.on('data', (chunk: Buffer) => controller.enqueue(new Uint8Array(chunk)))
          gunzip.on('error', (err) => controller.error(err))
        },
        transform(chunk) {
          return new Promise<void>((resolve, reject) => {
            const view = ArrayBuffer.isView(chunk)
              ? new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength)
              : new Uint8Array(chunk)
            gunzip.write(view, (err) => (err ? reject(err) : resolve()))
          })
        },
        flush() {
          return new Promise<void>((resolve, reject) => {
            gunzip.once('end', () => resolve())
            gunzip.once('error', reject)
            gunzip.end()
          })
        },
      })
      this.readable = transform.readable as unknown as ReadableStream<Uint8Array>
      this.writable = transform.writable as unknown as WritableStream<BufferSource>
    }
  }

  return {
    Ctor: TrackedDecompressionStream as unknown as typeof DecompressionStream,
    getCalls: () => calls,
    reset: () => {
      calls = 0
    },
  }
}

interface FakeIdbOptions {
  failPutWith?: DOMException | Error
  failGetWith?: DOMException | Error
}

function createFakeIdbDatabase(backingStore: Map<string, unknown>, opts: FakeIdbOptions = {}): {
  db: IDBDatabase
  closed: () => boolean
} {
  let isClosed = false

  const makeRequest = <T>(
    tx: { oncomplete: (() => void) | null; onerror: (() => void) | null; error: unknown },
    run: () => T,
    errorToFailWith?: unknown,
  ): IDBRequest<T> => {
    const req: {
      result: T | undefined
      error: unknown
      onsuccess: ((ev: Event) => void) | null
      onerror: ((ev: Event) => void) | null
    } = {
      result: undefined,
      error: null,
      onsuccess: null,
      onerror: null,
    }
    queueMicrotask(() => {
      if (errorToFailWith) {
        req.error = errorToFailWith
        tx.error = errorToFailWith
        req.onerror?.(new Event('error'))
        tx.onerror?.()
        return
      }
      try {
        req.result = run()
        req.onsuccess?.(new Event('success'))
        tx.oncomplete?.()
      } catch (err) {
        req.error = err
        tx.error = err
        req.onerror?.(new Event('error'))
        tx.onerror?.()
      }
    })
    return req as unknown as IDBRequest<T>
  }

  const db = {
    objectStoreNames: {
      contains: (name: string) => name === DICT_CACHE_STORE_NAME,
    },
    close: () => {
      isClosed = true
    },
    onversionchange: null,
    transaction: (_storeName: string, _mode: IDBTransactionMode) => {
      const tx: {
        oncomplete: (() => void) | null
        onerror: (() => void) | null
        onabort: (() => void) | null
        error: unknown
        objectStore: (name: string) => IDBObjectStore
      } = {
        oncomplete: null,
        onerror: null,
        onabort: null,
        error: null,
        objectStore: () =>
          ({
            get: (key: string) => makeRequest(tx, () => backingStore.get(key), opts.failGetWith),
            put: (value: unknown, key: string) =>
              makeRequest(
                tx,
                () => {
                  backingStore.set(key, value)
                  return key
                },
                opts.failPutWith,
              ),
            delete: (key: string) => {
              backingStore.delete(key)
              return {} as IDBRequest<undefined>
            },
            getAllKeys: () => makeRequest(tx, () => [...backingStore.keys()]),
          }) as unknown as IDBObjectStore,
      }
      return tx as unknown as IDBTransaction
    },
  } as unknown as IDBDatabase

  return { db, closed: () => isClosed }
}

function makeChunkedResponse(chunks: Uint8Array[]): Response {
  let index = 0
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (index < chunks.length) {
        controller.enqueue(chunks[index++]!)
      } else {
        controller.close()
      }
    },
  })
  return new Response(stream, { status: 200 })
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('dictionary-loader', () => {
  it('derives DICT_CACHE_VERSION from the bundled kuromoji version', () => {
    expect(DICT_CACHE_VERSION).toBe(`kuromoji-${kuromojiPkg.version}`)
  })

  it('uses native DecompressionStream on cold load, never calls fflate.gunzipSync, and populates IndexedDB', async () => {
    const payload = new TextEncoder().encode('hello kuromoji dictionary buffer payload')
    const gzipped = new Uint8Array(gzipSync(payload))
    const store = new Map<string, unknown>()
    const { db, closed } = createFakeIdbDatabase(store)

    const tracked = createTrackedDecompressionStream()

    const gunzipSpy = vi.fn((data: Uint8Array) => fflate.gunzipSync(data))
    const fflateSpy = vi.spyOn(fflate, 'gunzipSync')
    const fetchMock = vi.fn(async () => new Response(gzipped, { status: 200 }))

    let writesDone: Promise<void> | undefined
    const result = await loadDictionaryArrayBuffer('http://localhost/reader/dict/base.dat.gz', {
      fetchImpl: fetchMock as unknown as typeof fetch,
      openDatabase: async () => db,
      decompressionStreamCtor: tracked.Ctor,
      gunzipFallback: gunzipSpy,
      onWritesSettled: (p) => {
        writesDone = p
      },
    })
    await writesDone

    expect(new Uint8Array(result)).toEqual(payload)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(tracked.getCalls()).toBe(1)
    expect(gunzipSpy).not.toHaveBeenCalled()
    expect(fflateSpy).not.toHaveBeenCalled()
    expect(closed()).toBe(true)

    const cached = store.get(cacheKeyFor(DICT_CACHE_VERSION, 'base.dat.gz'))
    expect(cached).toBeInstanceOf(ArrayBuffer)
    expect(new Uint8Array(cached as ArrayBuffer)).toEqual(payload)
  })

  it('reads from IndexedDB on cache hit without fetching or decompressing', async () => {
    const payload = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])
    const store = new Map<string, unknown>([
      [cacheKeyFor(DICT_CACHE_VERSION, 'cc.dat.gz'), payload.buffer.slice(0)],
    ])
    const { db } = createFakeIdbDatabase(store)

    const tracked = createTrackedDecompressionStream()

    const gunzipSpy = vi.fn((data: Uint8Array) => fflate.gunzipSync(data))
    const fetchMock = vi.fn(async () => new Response(new Uint8Array(), { status: 200 }))

    let writesDone: Promise<void> | undefined
    const result = await loadDictionaryArrayBuffer('http://localhost/reader/dict/cc.dat.gz', {
      fetchImpl: fetchMock as unknown as typeof fetch,
      openDatabase: async () => db,
      decompressionStreamCtor: tracked.Ctor,
      gunzipFallback: gunzipSpy,
      onWritesSettled: (p) => {
        writesDone = p
      },
    })
    await writesDone

    expect(new Uint8Array(result)).toEqual(payload)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(tracked.getCalls()).toBe(0)
    expect(gunzipSpy).not.toHaveBeenCalled()
  })

  it('falls back to fflate.gunzipSync only when DecompressionStream is unavailable', async () => {
    const payload = new TextEncoder().encode('fallback decompression payload')
    const gzipped = new Uint8Array(gzipSync(payload))
    const store = new Map<string, unknown>()
    const { db } = createFakeIdbDatabase(store)

    const gunzipSpy = vi.fn((data: Uint8Array) => fflate.gunzipSync(data))
    const fetchMock = vi.fn(async () => new Response(gzipped, { status: 200 }))

    let writesDone: Promise<void> | undefined
    const result = await loadDictionaryArrayBuffer('http://localhost/reader/dict/tid.dat.gz', {
      fetchImpl: fetchMock as unknown as typeof fetch,
      openDatabase: async () => db,
      decompressionStreamCtor: undefined,
      gunzipFallback: gunzipSpy,
      onWritesSettled: (p) => {
        writesDone = p
      },
    })
    await writesDone

    expect(new Uint8Array(result)).toEqual(payload)
    expect(gunzipSpy).toHaveBeenCalledTimes(1)
    expect(store.has(cacheKeyFor(DICT_CACHE_VERSION, 'tid.dat.gz'))).toBe(true)
  })

  it('passes non-gzipped responses through unchanged across streaming and split-chunk boundaries', async () => {
    const plain = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0xaa, 0xbb])
    const gunzipSpy = vi.fn((data: Uint8Array) => fflate.gunzipSync(data))
    const tracked = createTrackedDecompressionStream()

    const result = await loadDictionaryArrayBuffer('http://localhost/reader/dict/unk.dat.gz', {
      fetchImpl: (async () => makeChunkedResponse([plain.slice(0, 1), plain.slice(1)])) as unknown as typeof fetch,
      openDatabase: async () => {
        throw new Error('IDB disabled')
      },
      decompressionStreamCtor: tracked.Ctor,
      gunzipFallback: gunzipSpy,
    })

    expect(new Uint8Array(result)).toEqual(plain)
    expect(tracked.getCalls()).toBe(0)
    expect(gunzipSpy).not.toHaveBeenCalled()

    // Also verify split gzip magic bytes ([0x1f] in chunk 1, [0x8b, ...] in chunk 2) still decompress cleanly.
    const text = new TextEncoder().encode('split magic bytes test')
    const gzipped = new Uint8Array(gzipSync(text))
    const splitGzipResult = await loadDictionaryArrayBuffer('http://localhost/reader/dict/unk_map.dat.gz', {
      fetchImpl: (async () => makeChunkedResponse([gzipped.slice(0, 1), gzipped.slice(1)])) as unknown as typeof fetch,
      openDatabase: async () => {
        throw new Error('IDB disabled')
      },
      decompressionStreamCtor: tracked.Ctor,
      gunzipFallback: gunzipSpy,
    })

    expect(new Uint8Array(splitGzipResult)).toEqual(text)
    expect(tracked.getCalls()).toBe(1)
    expect(gunzipSpy).not.toHaveBeenCalled()
  })

  it('succeeds without error when indexedDB is undefined, rejects on open, or throws QuotaExceededError', async () => {
    const payload = new TextEncoder().encode('resilient payload')
    const gzipped = new Uint8Array(gzipSync(payload))
    const fetchMock = vi.fn(async () => new Response(gzipped, { status: 200 }))

    // 1. indexedDB undefined
    vi.stubGlobal('indexedDB', undefined)
    await expect(openDictDb()).rejects.toThrow(/not available/i)

    const resUndefined = await loadDictionaryArrayBuffer('http://localhost/reader/dict/base.dat.gz', {
      fetchImpl: fetchMock as unknown as typeof fetch,
    })
    expect(new Uint8Array(resUndefined)).toEqual(payload)

    // 2. open rejects
    const resReject = await loadDictionaryArrayBuffer('http://localhost/reader/dict/base.dat.gz', {
      fetchImpl: fetchMock as unknown as typeof fetch,
      openDatabase: async () => {
        throw new Error('IndexedDB upgrade blocked by another tab')
      },
    })
    expect(new Uint8Array(resReject)).toEqual(payload)

    // 3. QuotaExceededError on put
    const store = new Map<string, unknown>()
    const quotaError = new DOMException('Quota exceeded', 'QuotaExceededError')
    const { db } = createFakeIdbDatabase(store, { failPutWith: quotaError })
    let writesDone: Promise<void> | undefined
    const resQuota = await loadDictionaryArrayBuffer('http://localhost/reader/dict/base.dat.gz', {
      fetchImpl: fetchMock as unknown as typeof fetch,
      openDatabase: async () => db,
      onWritesSettled: (p) => {
        writesDone = p
      },
    })
    await writesDone
    expect(new Uint8Array(resQuota)).toEqual(payload)
    expect(store.size).toBe(0)
  })

  it('ignores stale version entries on read and purges obsolete versions when writing a newer version', async () => {
    const stalePayload = new Uint8Array([9, 9, 9])
    const freshPayload = new TextEncoder().encode('fresh v2 dictionary')
    const gzippedFresh = new Uint8Array(gzipSync(freshPayload))

    const store = new Map<string, unknown>([
      [cacheKeyFor('kuromoji-0.0.1', 'base.dat.gz'), stalePayload.buffer],
      [cacheKeyFor('kuromoji-0.0.1', 'cc.dat.gz'), stalePayload.buffer],
    ])
    const { db } = createFakeIdbDatabase(store)
    const fetchMock = vi.fn(async () => new Response(gzippedFresh, { status: 200 }))

    let writesDone: Promise<void> | undefined
    const result = await loadDictionaryArrayBuffer('http://localhost/reader/dict/base.dat.gz', {
      version: 'kuromoji-0.2.0',
      fetchImpl: fetchMock as unknown as typeof fetch,
      openDatabase: async () => db,
      onWritesSettled: (p) => {
        writesDone = p
      },
    })
    await writesDone

    expect(new Uint8Array(result)).toEqual(freshPayload)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(store.has(cacheKeyFor('kuromoji-0.0.1', 'base.dat.gz'))).toBe(false)
    expect(store.has(cacheKeyFor('kuromoji-0.0.1', 'cc.dat.gz'))).toBe(false)
    expect(store.has(cacheKeyFor('kuromoji-0.2.0', 'base.dat.gz'))).toBe(true)
  })

  it('never caches a 200 body that is not gzip, even when kuromoji accepts it', async () => {
    const store = new Map<string, unknown>()
    let writesDone: Promise<void> | undefined
    await buildBrowserTokenizer('http://localhost/reader/dict/', {
      fetchImpl: (async () => new Response(new Uint8Array([0x3c, 0x68, 0x74, 0x6d]), { status: 200 })) as unknown as typeof fetch,
      openDatabase: async () => createFakeIdbDatabase(store).db,
      decompressionStreamCtor: createTrackedDecompressionStream().Ctor,
      onWritesSettled: (p) => {
        writesDone = p
      },
    }).catch(() => undefined)
    await writesDone

    expect(store.size).toBe(0)
  })

  it('rejects instead of hanging when kuromoji throws while parsing a fetched file', async () => {
    const fetchImpl = (async () => new Response(new Uint8Array([0x3c, 0x68, 0x74]), { status: 200 })) as unknown as typeof fetch
    const outcome = await Promise.race([
      buildBrowserTokenizer('http://localhost/reader/dict/', {
        fetchImpl,
        openDatabase: async () => createFakeIdbDatabase(new Map()).db,
        decompressionStreamCtor: createTrackedDecompressionStream().Ctor,
      }).then(
        () => 'resolved',
        () => 'rejected',
      ),
      new Promise<string>((resolve) => setTimeout(() => resolve('pending'), 1_000)),
    ])

    expect(outcome).toBe('rejected')
  })

  const DICT_DIR = 'public/reader/dict/'
  describe.skipIf(!existsSync(`${DICT_DIR}base.dat.gz`))('end-to-end IPADIC parity and cache hits', () => {
    it('builds byte-for-byte identical tokens on cold and warm cached loads without calling fflate.gunzipSync', async () => {
      const baseline = await new Promise<Tokenizer<IpadicFeatures>>((resolve, reject) =>
        kuromoji.builder({ dicPath: DICT_DIR }).build((err, t) => (err ? reject(err) : resolve(t))),
      )

      const store = new Map<string, unknown>()
      let fetchCalls = 0
      const fetchImpl = (async (input: string | URL | Request) => {
        fetchCalls++
        const url = String(input)
        const file = url.split('/').pop()!
        const bytes = readFileSync(`${DICT_DIR}${file}`)
        return new Response(new Uint8Array(bytes), { status: 200 })
      }) as unknown as typeof fetch

      const tracked = createTrackedDecompressionStream()
      const gunzipSpy = vi.fn((data: Uint8Array) => fflate.gunzipSync(data))

      // 1. Cold load
      let coldWrites: Promise<void> | undefined
      const coldTokenizer = await buildBrowserTokenizer('http://localhost/reader/dict/', {
        fetchImpl,
        openDatabase: async () => createFakeIdbDatabase(store).db,
        decompressionStreamCtor: tracked.Ctor,
        gunzipFallback: gunzipSpy,
        onWritesSettled: (p) => {
          coldWrites = p
        },
      })
      await coldWrites

      expect(fetchCalls).toBe(12)
      expect(tracked.getCalls()).toBe(12)
      expect(gunzipSpy).not.toHaveBeenCalled()
      expect(store.size).toBe(12)

      // 2. Warm reload (should hit IDB for all 12 files, zero fetches, zero decompressions)
      fetchCalls = 0
      tracked.reset()
      let warmWrites: Promise<void> | undefined
      const warmTokenizer = await buildBrowserTokenizer('http://localhost/reader/dict/', {
        fetchImpl,
        openDatabase: async () => createFakeIdbDatabase(store).db,
        decompressionStreamCtor: tracked.Ctor,
        gunzipFallback: gunzipSpy,
        onWritesSettled: (p) => {
          warmWrites = p
        },
      })
      await warmWrites

      expect(fetchCalls).toBe(0)
      expect(tracked.getCalls()).toBe(0)
      expect(gunzipSpy).not.toHaveBeenCalled()

      // 3. Exact IpadicFeatures parity
      const samples = [
        '私は昨日、図書館で日本語の本を読んでいました。',
        '明日は雨が降るでしょう。',
        'ファンタジーのパーティーに行く。',
      ]
      for (const sentence of samples) {
        const expected = baseline.tokenize(sentence)
        expect(coldTokenizer.tokenize(sentence)).toEqual(expected)
        expect(warmTokenizer.tokenize(sentence)).toEqual(expected)
      }
    }, 30_000)
  })
})
