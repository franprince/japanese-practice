import { describe, expect, test, mock, spyOn } from "bun:test"
import { openDb, resetDbConnection } from "@/lib/core/db"
import { WordsetAcquisition } from "../acquisition"
import { encodeCompactWordset } from "../compact"
import { ConsentRequired, WordsetError } from "../errors"
import { normalizeLang } from "../policy"
import {
  cacheTransaction,
  createWordsetEnvelope,
  decodeWordsetEnvelope,
  indexedDbStorage,
  LEGACY_STORED_WORDSET_FORMAT,
  STORED_WORDSET_FORMAT,
} from "../storage"
import { validateWordset } from "../validation"
import { downloadWordset, downloadWordsetWithEnvelope } from "../transport"
import type { AcquisitionState, StoredWordsetEnvelope, WordsetEvent, WordsetFetch, WordsetStorage } from "../contracts"
import { fixtureChecksum, fixtureManifest } from "@/test/wordset-fixture"
import type { WordSets } from "@/types/api"

const dataset = (version = 1): WordSets => ({
  version,
  hiraganaWords: [{ kana: "あ", romaji: "a", type: "hiragana", groups: ["h1"] }],
  katakanaWords: [], bothForms: [],
})
const response = (data: unknown = dataset()) => new Response(JSON.stringify(data))
const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}
function harness(mobile = true, cached?: unknown, saveData = false) {
  const entries = new Map<string, unknown>(cached ? [["en", cached]] : [])
  const storage: WordsetStorage = {
    read: mock(async lang => entries.get(lang)),
    write: mock(async (lang, data) => { entries.set(lang, data) }),
    remove: mock(async lang => { entries.delete(lang) }),
  }
  const fetcher = mock<WordsetFetch>(async () => response())
  const metadata = mock(async () => response(fixtureManifest(dataset())))
  const confirmation = mock((_lang: string, _value: boolean) => {})
  const service = new WordsetAcquisition({ storage, fetch: (input, init) => String(input).endsWith("manifest.json") ? metadata() : fetcher(input, init), mobile: () => mobile, saveData: () => saveData, confirmation })
  const states: AcquisitionState[] = []
  const events: WordsetEvent[] = []
  service.subscribe(state => states.push(state))
  service.subscribeUpdates(event => events.push(event))
  return { service, entries, storage, fetcher, metadata, confirmation, states, events }
}

describe("wordset validation and transport", () => {
  test("validates the existing payload contract without mutation, including every entry", () => {
    const data = { ...dataset(), extra: "preserved" }
    expect(validateWordset(data)).toBe(data)
    expect(() => validateWordset({ ...data, bothForms: false })).toThrow(WordsetError)
    for (const patch of [{ kana: " " }, { romaji: "" }, { type: "other" }, { groups: [1] }, { meaning: 7 }, { kanji: null }, { length: -1 }]) {
      expect(() => validateWordset({ ...data, hiraganaWords: [...data.hiraganaWords, { ...data.hiraganaWords[0], ...patch }] })).toThrow(WordsetError)
    }
    for (const version of [0, -1, 1.5, "1", NaN]) expect(() => validateWordset({ ...data, version })).toThrow(WordsetError)
  })
  test("accepts both complete production datasets", async () => {
    for (const lang of ["en", "es"]) {
      const data = await Bun.file(`data/wordset-${lang}.json`).json()
      expect(validateWordset(data)).toBe(data)
    }
  })
  const transport = (payload: () => Promise<Response> | Response, data = dataset()): WordsetFetch =>
    async input => String(input).endsWith("manifest.json") ? response(fixtureManifest(data)) : payload()
  test.each([
    ["http", () => new Response("error", { status: 503 })],
    ["http", () => new Response(null, { status: 304 })],
    ["aborted", () => new Response("")],
    ["aborted", () => new Response("{}")],
  ] as const)("rejects %s asset responses", async (kind, makeResponse) => {
    await expect(downloadWordset(transport(makeResponse), "en")).rejects.toMatchObject({ kind })
  })
  test("classifies network and unexpected stream failures", async () => {
    await expect(downloadWordset(transport(() => { throw new TypeError("offline") }), "en")).rejects.toMatchObject({ kind: "network" })
    const stream = new ReadableStream({ start(controller) { controller.error(new Error("connection lost")) } })
    await expect(downloadWordset(transport(() => new Response(stream)), "en")).rejects.toMatchObject({ kind: "aborted" })
  })
  test("uses manifest size for decoded progress even with compressed content length", async () => {
    const body = JSON.stringify(dataset())
    const progress = mock((_received: number, _total: number | null) => {})
    await downloadWordset(transport(() => new Response(body, { headers: { "content-length": "12", "content-encoding": "gzip" } })), "en", { progress })
    const bytes = new TextEncoder().encode(body).length
    expect(progress.mock.calls.at(-1)).toEqual([bytes, bytes])
  })
  test("current checksums fetch only a revalidated manifest; mobile checks never download", async () => {
    const fetcher = mock<WordsetFetch>(async () => response(fixtureManifest(dataset())))
    expect(await downloadWordset(fetcher, "en", { checksum: fixtureChecksum(dataset()), metadataOnly: true })).toBe("not-modified")
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher.mock.calls[0]?.[0]).toBe("/wordsets/manifest.json")
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ cache: "no-cache" })
    expect(await downloadWordset(fetcher, "en", { checksum: "old", metadataOnly: true })).toBe("update-available")
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

})

describe("durable cache transactions", () => {
  function transaction() {
    const req = { result: dataset(), error: null, onerror: null } as unknown as IDBRequest
    const tx = { objectStore: () => ({}), error: null, oncomplete: null, onerror: null, onabort: null } as unknown as IDBTransaction
    const close = mock(() => {})
    const open = async () => ({ transaction: () => tx, close }) as unknown as IDBDatabase
    const fire = (target: IDBTransaction | IDBRequest, event: string) => {
      const handler = (target as unknown as Record<string, (event: Event) => void>)[`on${event}`]
      handler?.call(target, new Event(event))
    }
    return { req, tx, close, open, fire }
  }
  test("waits for transaction complete, then closes the connection", async () => {
    const t = transaction()
    let finished = false
    const pending = cacheTransaction("en", "readwrite", () => t.req, t.open).then(result => { finished = true; return result })
    await Promise.resolve()
    expect(finished).toBe(false)
    expect(t.close).not.toHaveBeenCalled()
    t.fire(t.tx, "complete")
    expect(await pending).toEqual(dataset())
    expect(t.close).toHaveBeenCalledTimes(1)
  })
  test.each(["request", "error", "abort", "quota"])("rejects %s even if completion follows", async kind => {
    const t = transaction()
    const pending = cacheTransaction("en", "readwrite", () => t.req, t.open)
    const outcome = pending.catch(error => error)
    await Promise.resolve()
    if (kind === "quota") Object.defineProperty(t.req, "error", { value: new DOMException("full", "QuotaExceededError") })
    t.fire(kind === "request" || kind === "quota" ? t.req : t.tx, kind === "abort" ? "abort" : "error")
    t.fire(t.tx, "complete")
    expect(await outcome).toMatchObject({ kind: "storage" })
    expect(t.close).toHaveBeenCalledTimes(1)
  })
  test("wraps open and synchronous transaction failures", async () => {
    await expect(cacheTransaction("en", "readonly", () => { throw new Error("unused") }, async () => { throw new Error("unavailable") })).rejects.toMatchObject({ kind: "storage" })
    const t = transaction()
    await expect(cacheTransaction("en", "readwrite", () => { throw new Error("put failed") }, t.open)).rejects.toMatchObject({ kind: "storage" })
    // The browser can complete the empty transaction after put throws.
    expect(() => t.fire(t.tx, "complete")).not.toThrow()
    expect(t.close).toHaveBeenCalled()
  })
  test("cancellation aborts the pending IndexedDB transaction", async () => {
    const t = transaction()
    t.tx.abort = mock(() => t.fire(t.tx, "abort"))
    const controller = new AbortController()
    const outcome = cacheTransaction("en", "readwrite", () => t.req, t.open, controller.signal).catch(error => error)
    await Promise.resolve()
    controller.abort()
    expect(await outcome).toMatchObject({ kind: "storage" })
    expect(t.tx.abort).toHaveBeenCalledTimes(1)
    expect(t.close).toHaveBeenCalledTimes(1)
  })
})

describe("acquisition lifecycle", () => {
  test("explicit availability checks detect cache eviction despite a memory entry", async () => {
    const h = harness(true, undefined, true)
    await h.service.acquire("en", { consent: true })
    h.entries.clear()
    await expect(h.service.acquire("en", { verifyCache: true })).rejects.toBeInstanceOf(ConsentRequired)
    await expect(h.service.acquire("en")).rejects.toBeInstanceOf(ConsentRequired)
    expect(h.fetcher).toHaveBeenCalledTimes(1)
  })
  test("successful mobile manifest checks announce availability without replacing data", async () => {
    const h = harness(true, dataset())
    await h.service.acquire("en")
    await h.service.revalidate("en", dataset())
    expect(h.metadata).toHaveBeenCalled()
    expect(h.fetcher).not.toHaveBeenCalled()
    expect(h.events).toContainEqual({ type: "update-available", lang: "en" })
    expect(h.storage.write).not.toHaveBeenCalled()
  })
  test("manual persistence failures reject even on desktop without success events", async () => {
    const h = harness(false)
    h.storage.write = async () => { throw new Error("quota") }
    await expect(h.service.update("en")).rejects.toMatchObject({ kind: "storage" })
    expect(h.events.some(event => event.type === "updated")).toBe(false)
  })
  test("mobile cache misses require consent when Save-Data is active or full tier is requested", async () => {
    const saveDataHarness = harness(true, undefined, true)
    await expect(saveDataHarness.service.acquire("ja")).rejects.toBeInstanceOf(ConsentRequired)
    expect(saveDataHarness.service.state("en").status).toBe("awaiting-consent")
    expect(saveDataHarness.fetcher).not.toHaveBeenCalled()
    expect(saveDataHarness.confirmation).toHaveBeenCalledWith("en", false)
    expect(normalizeLang("JA")).toBe("en")

    const fullTierHarness = harness(true, undefined, false)
    await expect(fullTierHarness.service.acquire("ja", { tier: "full" })).rejects.toBeInstanceOf(ConsentRequired)
    expect(fullTierHarness.service.state("en").status).toBe("awaiting-consent")
    expect(fullTierHarness.fetcher).not.toHaveBeenCalled()
  })
  test("confirms only after validation, transaction completion and read-back", async () => {
    const h = harness()
    const commit = deferred<void>()
    h.storage.write = mock(async (lang, data) => { await commit.promise; h.entries.set(lang, data) })
    const persisting = deferred<void>()
    h.service.subscribe(state => { if (state.status === "persisting") persisting.resolve() })
    const pending = h.service.acquire("en", { consent: true })
    await persisting.promise
    expect(h.service.state("en").status).toBe("persisting")
    expect(h.confirmation).not.toHaveBeenCalledWith("en", true)
    commit.resolve()
    expect(await pending).toMatchObject(dataset())
    expect(h.storage.read).toHaveBeenCalledTimes(2)
    expect(h.confirmation).toHaveBeenCalledWith("en", true)
    expect(h.service.state("en")).toMatchObject({ status: "ready", persistence: "durable" })
  })
  test.each([true, false])("storage failure respects mobile=%s policy", async mobile => {
    const h = harness(mobile)
    h.storage.write = async () => { throw new Error("quota") }
    const pending = h.service.acquire("en", { consent: true })
    if (mobile) {
      await expect(pending).rejects.toMatchObject({ kind: "storage" })
      expect(h.service.state("en").status).toBe("failed")
      expect(h.confirmation).not.toHaveBeenCalledWith("en", true)
    } else {
      expect(await pending).toMatchObject(dataset())
      expect(h.service.state("en")).toMatchObject({ status: "ready", persistence: "memory", warning: { kind: "storage" } })
    }
  })
  test("read-back failure cannot confirm or enable words", async () => {
    const h = harness()
    h.storage.write = async () => {}
    await expect(h.service.acquire("en", { consent: true })).rejects.toMatchObject({ kind: "storage" })
    expect(h.confirmation).not.toHaveBeenCalledWith("en", true)
  })
  test("read-back rejects an older asset even when its numeric version matches", async () => {
    const h = harness()
    h.storage.write = async (lang, data) => { h.entries.set(lang, { ...data, assetChecksum: "0".repeat(64) }) }
    await expect(h.service.acquire("en", { consent: true })).rejects.toMatchObject({ kind: "storage" })
    expect(h.confirmation).not.toHaveBeenCalledWith("en", true)
  })
  test.each([
    ["non-object record", () => "corrupt"],
    ["mismatched format", (data: StoredWordsetEnvelope) => ({ ...data, format: "legacy" })],
    ["legacy format on binary bytes", (data: StoredWordsetEnvelope) => ({ ...data, format: LEGACY_STORED_WORDSET_FORMAT })],
    ["mismatched version", (data: StoredWordsetEnvelope) => ({ ...data, version: data.version + 1 })],
    ["mismatched byte length", (data: StoredWordsetEnvelope) => ({ ...data, bytes: data.bytes.slice(0, data.bytes.byteLength - 1) })],
    ["same-size corrupt bytes", (data: StoredWordsetEnvelope) => ({ ...data, bytes: new Uint8Array(data.bytes.length) })],
    ["empty bytes", (data: StoredWordsetEnvelope) => ({ ...data, bytes: new Uint8Array(0) })],
    ["non-Uint8Array bytes", (data: StoredWordsetEnvelope) => ({ ...data, bytes: "not-bytes" })],
  ] as const)("read-back rejects %s with storage error", async (_label, mutate) => {
    const h = harness(true)
    h.storage.write = async (lang, data) => { h.entries.set(lang, mutate(data as StoredWordsetEnvelope)) }
    await expect(h.service.acquire("en", { consent: true })).rejects.toMatchObject({ kind: "storage" })
    expect(h.confirmation).not.toHaveBeenCalledWith("en", true)
  })
  test.each([false, true])("cold acquire on mobile=%s validates downloaded compact payload exactly once", async mobile => {
    const sample = dataset()
    const compact = encodeCompactWordset(sample)
    const h = harness(mobile)
    h.metadata.mockImplementation(async () => response(fixtureManifest(compact)))
    h.fetcher.mockImplementation(async () => response(compact))

    let kanaTrims = 0
    let romajiTrims = 0
    const originalTrim = String.prototype.trim
    const trimSpy = spyOn(String.prototype, "trim").mockImplementation(function (this: string) {
      if (this === "あ") kanaTrims += 1
      if (this === "a") romajiTrims += 1
      return originalTrim.call(this)
    })
    try {
      const result = await h.service.acquire("en", { consent: true })
      expect(result).toMatchObject(sample)
      expect(kanaTrims).toBe(1)
      expect(romajiTrims).toBe(0)
    } finally {
      trimSpy.mockRestore()
    }
  })
  test("revalidate and update persist downloaded compact payloads without re-validating", async () => {
    const v1 = dataset(1)
    const v2 = dataset(2)
    const compactV2 = encodeCompactWordset(v2)
    const h = harness(false, { ...v1, assetChecksum: fixtureChecksum(v1) })
    h.metadata.mockImplementation(async () => response(fixtureManifest(compactV2)))
    h.fetcher.mockImplementation(async () => response(compactV2))

    let kanaTrims = 0
    let romajiTrims = 0
    const originalTrim = String.prototype.trim
    const trimSpy = spyOn(String.prototype, "trim").mockImplementation(function (this: string) {
      if (this === "あ") kanaTrims += 1
      if (this === "a") romajiTrims += 1
      return originalTrim.call(this)
    })
    try {
      await h.service.revalidate("en", { ...v1, assetChecksum: fixtureChecksum(v1) })
      expect(kanaTrims).toBe(1)
      expect(romajiTrims).toBe(0)

      kanaTrims = 0
      romajiTrims = 0
      await h.service.update("en")
      expect(kanaTrims).toBe(1)
      expect(romajiTrims).toBe(0)
    } finally {
      trimSpy.mockRestore()
    }
  })
  test("public prime still validates untrusted inputs before persistence", async () => {
    const h = harness(false)
    await expect(h.service.prime("en", { version: 0 })).rejects.toMatchObject({ kind: "validation" })
    await expect(
      h.service.prime("en", { ...dataset(), hiraganaWords: [{ kana: " ", romaji: "a", type: "hiragana", groups: [] }] }),
    ).rejects.toMatchObject({ kind: "validation" })
    expect(h.storage.write).not.toHaveBeenCalled()
  })
  test("failed cache reads are explicit; desktop can continue with a valid download", async () => {
    for (const mobile of [true, false]) {
      const h = harness(mobile)
      h.storage.read = async () => { throw new Error("blocked") }
      const pending = h.service.acquire("en", { consent: true })
      if (mobile) await expect(pending).rejects.toMatchObject({ kind: "storage" })
      else expect(await pending).toMatchObject(dataset())
    }
  })
  test("corrupt cache is evicted and removal errors are observable", async () => {
    const h = harness(true, { invalid: true }, true)
    h.storage.remove = mock(async () => { throw new Error("blocked") })
    await expect(h.service.acquire("en")).rejects.toBeInstanceOf(ConsentRequired)
    expect(h.storage.remove).toHaveBeenCalledWith("en")
    expect(h.events.map(event => "error" in event ? event.error.kind : "")).toEqual(["validation", "storage"])
    expect(h.confirmation).not.toHaveBeenCalledWith("en", true)
  })
  test("cache hit survives localStorage failure and background HTTP errors", async () => {
    const h = harness(true, dataset())
    h.confirmation.mockImplementation(() => { throw new Error("localStorage blocked") })
    h.metadata.mockImplementation(async () => new Response(null, { status: 500 }))
    expect(await h.service.acquire("ja")).toMatchObject(dataset())
    await h.service.revalidate("en", dataset())
    expect(h.service.state("en").status).toBe("ready")
    expect(h.events.some(event => event.type === "revalidation-failed")).toBe(true)
    expect(h.events.some(event => event.type === "update-available")).toBe(false)
  })
  test("concurrent callers share normalized work; failures do not poison retry", async () => {
    const h = harness(false)
    h.fetcher.mockImplementationOnce(async () => { throw new Error("offline") })
    const results = await Promise.allSettled([h.service.acquire("ja"), h.service.acquire("en")])
    expect(results.map(result => result.status)).toEqual(["rejected", "rejected"])
    expect(h.fetcher).toHaveBeenCalledTimes(1)
    await Promise.all([h.service.acquire("ja"), h.service.acquire("en")])
    expect(h.fetcher).toHaveBeenCalledTimes(2)
    await h.service.acquire("es")
    expect(h.fetcher).toHaveBeenCalledTimes(3)
  })
  test("cancellation suppresses stale results and permits an immediate retry", async () => {
    const h = harness()
    const slow = deferred<Response>()
    const started = deferred<void>()
    h.fetcher.mockImplementationOnce(async () => { started.resolve(); return slow.promise })
    const controller = new AbortController()
    const pending = h.service.acquire("en", { consent: true, signal: controller.signal })
    const outcome = pending.catch(error => error)
    await started.promise
    controller.abort()
    expect(await outcome).toMatchObject({ name: "AbortError" })
    expect(h.service.state("en").status).toBe("awaiting-consent")
    await h.service.acquire("en", { consent: true })
    const count = h.states.length
    slow.resolve(response(dataset(2)))
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(h.states).toHaveLength(count)
    expect(await h.service.acquire("en")).toMatchObject(dataset())
    expect(h.storage.write).toHaveBeenCalledTimes(1)
  })
  test("one cancelled caller does not abort another caller's shared request", async () => {
    const h = harness()
    const slow = deferred<Response>()
    const started = deferred<void>()
    h.fetcher.mockImplementation(async () => { started.resolve(); return slow.promise })
    const controller = new AbortController()
    const first = h.service.acquire("en", { consent: true, signal: controller.signal })
    const outcome = first.catch(error => error)
    const second = h.service.acquire("ja", { consent: true })
    await started.promise
    controller.abort()
    expect(await outcome).toMatchObject({ name: "AbortError" })
    slow.resolve(response())
    expect(await second).toMatchObject(dataset())
    expect(h.fetcher.mock.calls[0]?.[1]?.signal?.aborted).toBe(false)
  })
  test("cancelling during persistence prevents confirmation and ready", async () => {
    const h = harness()
    const commit = deferred<void>()
    const writing = deferred<void>()
    h.storage.write = async () => { writing.resolve(); await commit.promise }
    const controller = new AbortController()
    const pending = h.service.acquire("en", { consent: true, signal: controller.signal })
    const outcome = pending.catch(error => error)
    await writing.promise
    controller.abort()
    commit.resolve()
    expect(await outcome).toMatchObject({ name: "AbortError" })
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(h.service.state("en").status).toBe("awaiting-consent")
    expect(h.confirmation).not.toHaveBeenCalledWith("en", true)
  })
  test("background refresh commits before publishing, and current checksums leave data unchanged", async () => {
    const h = harness(false, dataset())
    h.metadata.mockImplementation(async () => response(fixtureManifest(dataset(2))))
    h.fetcher.mockImplementation(async () => response(dataset(2)))
    expect(await h.service.acquire("en")).toMatchObject(dataset())
    await h.service.revalidate("en", dataset())
    expect(await h.service.acquire("en")).toMatchObject(dataset(2))
    const stored = h.entries.get("en") as StoredWordsetEnvelope
    expect(stored).toMatchObject({ format: STORED_WORDSET_FORMAT, version: 2, assetChecksum: fixtureChecksum(dataset(2)) })
    expect(stored.bytes).toBeInstanceOf(Uint8Array)
    expect(decodeWordsetEnvelope(stored)).toMatchObject(dataset(2))
    expect(h.events).toContainEqual({ type: "updated", lang: "en" })
    h.metadata.mockImplementation(async () => response(fixtureManifest(dataset(2))))
    const count = h.events.length
    await h.service.revalidate("en", { ...dataset(2), assetChecksum: fixtureChecksum(dataset(2)) })
    expect(h.events).toHaveLength(count)
  })
  test.each(["network", "http", "parse", "validation", "storage"])("failed background %s preserves the previous cache", async kind => {
    const initial = { ...dataset(), assetChecksum: fixtureChecksum(dataset()) }
    const h = harness(false, createWordsetEnvelope(initial))
    await h.service.acquire("en")
    await h.service.revalidate("en", initial)
    h.metadata.mockImplementation(async () => {
      if (kind === "network") throw new Error("offline")
      if (kind === "http") return new Response(null, { status: 500 })
      if (kind === "parse") return new Response("{")
      return response(kind === "validation" ? {} : fixtureManifest(dataset(2)))
    })
    h.fetcher.mockImplementation(async () => response(dataset(2)))
    if (kind === "storage") h.storage.write = async () => { throw new Error("quota") }
    await h.service.revalidate("en", dataset())
    expect(await h.service.acquire("en")).toMatchObject(dataset())
    expect(decodeWordsetEnvelope(h.entries.get("en"))).toMatchObject(dataset())
    expect(h.service.state("en").status).toBe("ready")
    expect(h.events.at(-1)).toMatchObject({ type: "revalidation-failed", error: { kind } })
  })
  test("manual updates reject failure and subscriptions can unsubscribe", async () => {
    const h = harness()
    const listener = mock((_event: WordsetEvent) => {})
    const unsubscribe = h.service.subscribeUpdates(listener)
    h.fetcher.mockImplementationOnce(async () => new Response(null, { status: 500 }))
    await expect(h.service.update("en")).rejects.toMatchObject({ kind: "http" })
    expect(listener).not.toHaveBeenCalled()
    expect(await h.service.update("en")).toMatchObject(dataset())
    expect(listener).toHaveBeenCalledWith({ type: "updated", lang: "en" })
    unsubscribe()
    await h.service.update("en")
    expect(listener).toHaveBeenCalledTimes(1)
  })
})

describe("compact binary envelope storage and verification", () => {
  test("indexedDbStorage.write stores a compact binary envelope for both envelopes and expanded WordSets", async () => {
    const putCalls: unknown[] = []
    const originalIndexedDb = globalThis.indexedDB
    const fakeStore = {
      put: mock((value: unknown) => {
        putCalls.push(value)
        return { error: null, onerror: null, result: undefined } as unknown as IDBRequest
      }),
    }
    const fakeDb = {
      transaction: () => {
        const tx = {
          objectStore: () => fakeStore,
          error: null,
          oncomplete: null as (() => void) | null,
          onerror: null,
          onabort: null,
        }
        queueMicrotask(() => tx.oncomplete?.())
        return tx
      },
      close: mock(() => {}),
    } as unknown as IDBDatabase
    const fakeIndexedDb = {
      open: () => {
        const req = {
          result: fakeDb,
          error: null,
          onsuccess: null as (() => void) | null,
          onerror: null,
          onblocked: null,
          onupgradeneeded: null,
        }
        queueMicrotask(() => req.onsuccess?.())
        return req
      },
    } as unknown as IDBFactory
    Object.defineProperty(globalThis, "indexedDB", { value: fakeIndexedDb, configurable: true })
    try {
      const sample = { ...dataset(3), assetChecksum: fixtureChecksum(dataset(3)) }
      await indexedDbStorage.write("en", sample)
      expect(putCalls).toHaveLength(1)
      const storedFromExpanded = putCalls[0] as StoredWordsetEnvelope
      expect(storedFromExpanded.format).toBe(STORED_WORDSET_FORMAT)
      expect(storedFromExpanded.version).toBe(3)
      expect(storedFromExpanded.assetChecksum).toBe(sample.assetChecksum)
      expect(storedFromExpanded.bytes).toBeInstanceOf(Uint8Array)
      expect(decodeWordsetEnvelope(storedFromExpanded)).toEqual(sample)

      const prebuilt = createWordsetEnvelope(sample)
      await indexedDbStorage.write("en", prebuilt)
      expect(putCalls[1]).toBe(prebuilt)
    } finally {
      Object.defineProperty(globalThis, "indexedDB", { value: originalIndexedDb, configurable: true })
    }
  })

  test("downloadWordsetWithEnvelope preserves compact bytes without re-encoding and prime avoids decoding on mobile read-back", async () => {
    const compactPayload = encodeCompactWordset(dataset(2))
    const compactJson = JSON.stringify(compactPayload)
    const compactBytes = new TextEncoder().encode(compactJson)
    const manifest = fixtureManifest(compactPayload)
    const entries = new Map<string, unknown>()
    const storage: WordsetStorage = {
      read: mock(async lang => entries.get(lang)),
      write: mock(async (lang, data) => { entries.set(lang, data) }),
      remove: mock(async lang => { entries.delete(lang) }),
    }
    const confirmation = mock((_lang: string, _value: boolean) => {})
    const service = new WordsetAcquisition({
      storage,
      fetch: async input => String(input).endsWith("manifest.json")
        ? new Response(JSON.stringify(manifest))
        : new Response(compactBytes),
      mobile: () => true,
      confirmation,
    })

    const parseSpy = mock(JSON.parse)
    const originalParse = JSON.parse
    JSON.parse = parseSpy as typeof JSON.parse
    try {
      const loaded = await service.acquire("en", { consent: true })
      expect(loaded).toEqual({ ...dataset(2), assetChecksum: manifest.datasets.en.checksum })
      // JSON.parse runs once for manifest and once for the downloaded payload; mobile verification does NOT parse.
      expect(parseSpy).toHaveBeenCalledTimes(2)
    } finally {
      JSON.parse = originalParse
    }

    const saved = entries.get("en") as StoredWordsetEnvelope
    expect(saved.format).toBe(STORED_WORDSET_FORMAT)
    expect(saved.version).toBe(2)
    expect(saved.assetChecksum).toBe(manifest.datasets.en.checksum)
    expect(saved.bytes).toBeInstanceOf(Uint8Array)
    expect(saved.bytes.byteLength).toBeGreaterThan(0)
    expect(decodeWordsetEnvelope(saved)).toMatchObject({
      version: 2,
      assetChecksum: manifest.datasets.en.checksum,
    })
    expect(confirmation).toHaveBeenCalledWith("en", true)
  })

  test("mobile verification rejects byte-length mismatch without decoding word objects", async () => {
    const h = harness(true)
    h.storage.write = async (lang, data) => {
      const env = data as StoredWordsetEnvelope
      h.entries.set(lang, { ...env, bytes: env.bytes.slice(0, env.bytes.byteLength - 1) })
    }
    await expect(h.service.acquire("en", { consent: true })).rejects.toMatchObject({ kind: "storage" })
    expect(h.confirmation).not.toHaveBeenCalledWith("en", true)
  })

  test("readCache decodes binary envelopes, supports legacy expanded WordSets, and evicts corrupt envelopes", async () => {
    const sample = { ...dataset(4), assetChecksum: fixtureChecksum(dataset(4)) }
    const envelope = createWordsetEnvelope(sample)
    const hEnvelope = harness(false, envelope)
    expect(await hEnvelope.service.readCache("en")).toEqual(sample)

    const hLegacy = harness(false, sample)
    expect(await hLegacy.service.readCache("en")).toEqual(sample)

    const corruptEnvelope: StoredWordsetEnvelope = {
      format: STORED_WORDSET_FORMAT,
      version: 4,
      assetChecksum: sample.assetChecksum,
      bytes: new TextEncoder().encode("{not-json"),
    }
    const hCorrupt = harness(false, corruptEnvelope)
    expect(await hCorrupt.service.readCache("en")).toBeNull()
    expect(hCorrupt.storage.remove).toHaveBeenCalledWith("en")
    expect(hCorrupt.events).toContainEqual(expect.objectContaining({ type: "diagnostic", lang: "en", error: expect.objectContaining({ kind: "validation" }) }))
  })

  test("direct prime encodes expanded WordSets into a compact binary envelope", async () => {
    const h = harness(true)
    const sample = dataset(5)
    expect(await h.service.prime("en", sample)).toEqual(sample)
    const stored = h.entries.get("en") as StoredWordsetEnvelope
    expect(stored.format).toBe(STORED_WORDSET_FORMAT)
    expect(stored.version).toBe(5)
    expect(stored.bytes).toBeInstanceOf(Uint8Array)
    expect(await h.service.readCache("en")).toEqual(sample)
  })

  test("downloadWordsetWithEnvelope rejects checksum mismatch before decoding or parsing JSON", async () => {
    const manifest = fixtureManifest(dataset())
    const corruptedBody = "{".repeat(manifest.datasets.en.bytes)
    const parseSpy = mock(JSON.parse)
    const originalParse = JSON.parse
    JSON.parse = parseSpy as typeof JSON.parse
    try {
      await expect(downloadWordsetWithEnvelope(async input =>
        String(input).endsWith("manifest.json") ? new Response(JSON.stringify(manifest)) : new Response(corruptedBody), "en",
      )).rejects.toMatchObject({ kind: "validation" })
      // Only manifest JSON was parsed; corrupted payload was rejected by SHA-256 before JSON.parse.
      expect(parseSpy).toHaveBeenCalledTimes(1)
    } finally {
      JSON.parse = originalParse
    }
  })

  test("regression: downloadWordsetWithEnvelope and readCache preserve lazy bothForms getter on compact-v2", async () => {
    const sample = {
      version: 6,
      hiraganaWords: [{ kana: "あ", romaji: "a", type: "hiragana" as const, groups: ["h1"] }],
      katakanaWords: [{ kana: "ア", romaji: "a", type: "katakana" as const, groups: ["k1"] }],
      bothForms: [{ kana: "ア", romaji: "a", type: "katakana" as const, groups: ["k1"] }],
    }
    const compact = encodeCompactWordset(sample)
    expect(compact.deriveBothForms).toBe(true)
    const manifest = fixtureManifest(compact)

    const downloaded = await downloadWordsetWithEnvelope(async input =>
      String(input).endsWith("manifest.json") ? response(manifest) : response(compact), "en",
    )
    expect(typeof downloaded).not.toBe("string")
    if (typeof downloaded === "string") throw new Error("unexpected string result")
    expect(Object.getOwnPropertyDescriptor(downloaded.data, "bothForms")?.get).toBeTypeOf("function")
    expect(downloaded.data.assetChecksum).toBe(manifest.datasets.en.checksum)

    const h = harness(false, downloaded.envelope)
    const cached = await h.service.readCache("en")
    expect(cached).not.toBeNull()
    expect(Object.getOwnPropertyDescriptor(cached!, "bothForms")?.get).toBeTypeOf("function")
    expect(cached!.assetChecksum).toBe(manifest.datasets.en.checksum)
    const both = cached!.bothForms!
    expect(both).toHaveLength(1)
    expect(both[0]!.romaji).toBe("a")
    expect(both[0]!.groups).toEqual(["k1"])
    expect(both).toEqual(sample.bothForms)
    expect(Object.getOwnPropertyDescriptor(cached!, "bothForms")?.get).toBeUndefined()
  })

  test("readCache evicts a romaji offset that empties an ordinary syllable", async () => {
    const entry = createWordsetEnvelope({
      version: 1,
      hiraganaWords: [{ kana: "あ", type: "hiragana", romaji: "a" }, { kana: "す", type: "hiragana", romaji: "su" }],
      katakanaWords: [],
    })
    // No group or length overrides. The three-byte payload follows the
    // terminal group offset and the final two romaji offsets.
    const view = new DataView(entry.bytes.buffer)
    const offset = entry.bytes.length - 3 - 12
    expect(view.getUint32(offset, true)).toBe(1)
    view.setUint32(offset, 0, true)
    const h = harness(false, entry)
    expect(await h.service.readCache("en")).toBeNull()
    expect(h.entries.has("en")).toBe(false)
  })

  test("readCache evicts a group offset inside a multibyte character", async () => {
    const entry = createWordsetEnvelope({
      version: 1,
      hiraganaWords: [{ kana: "かき", type: "hiragana", groups: ["か", "き"] }],
      katakanaWords: [],
    })
    // The final two group offsets directly precede the six UTF-8 bytes.
    const view = new DataView(entry.bytes.buffer)
    const offset = entry.bytes.length - 6 - 8
    expect(view.getUint32(offset, true)).toBe(3)
    view.setUint32(offset, 1, true)
    const h = harness(false, entry)
    expect(await h.service.readCache("en")).toBeNull()
    expect(h.entries.has("en")).toBe(false)
  })

  test("warm-cache readCache decodes binary envelopes without JSON.parse or kana.trim, supports legacy compact-v1-bytes, and evicts corrupted binary buffers", async () => {
    const sample = {
      version: 7,
      assetChecksum: fixtureChecksum(dataset(7)),
      hiraganaWords: [{ kana: "みず", romaji: "mizu", type: "hiragana" as const, groups: ["h1", "h2"], meaning: "water", kanji: "水" }],
      katakanaWords: [{ kana: "ミズ", romaji: "mizu", type: "katakana" as const, groups: ["k1", "k2"], meaning: "water" }],
      bothForms: [{ kana: "ミズ", romaji: "mizu", type: "katakana" as const, groups: ["k1", "k2"], meaning: "water" }],
    }
    const compactPayload = encodeCompactWordset(sample)
    const compactJsonBytes = new TextEncoder().encode(JSON.stringify(compactPayload))

    // 1. Binary envelope warm read skips JSON.parse and per-word kana.trim()
    const fetcher = mock<WordsetFetch>()
      .mockResolvedValueOnce(response(fixtureManifest(compactPayload)))
      .mockResolvedValueOnce(response(compactPayload))
    const result = await downloadWordsetWithEnvelope(fetcher, "en")
    expect(result).toHaveProperty("envelope")
    const downloaded = result as Exclude<typeof result, string>
    expect(downloaded.envelope.format).toBe(STORED_WORDSET_FORMAT)

    const hBin = harness(false, downloaded.envelope)
    const parseSpy = mock(JSON.parse)
    const originalParse = JSON.parse
    const originalTrim = String.prototype.trim
    let kanaTrims = 0
    const trimSpy = spyOn(String.prototype, "trim").mockImplementation(function (this: string) {
      kanaTrims += Number(this === "みず" || this === "ミズ")
      return originalTrim.call(this)
    })
    JSON.parse = parseSpy as typeof JSON.parse
    try {
      const cached = await hBin.service.readCache("en")
      expect(cached).not.toBeNull()
      expect(parseSpy).not.toHaveBeenCalled()
      expect(kanaTrims).toBe(0)
      expect(cached!.hiraganaWords[0]!.kana).toBe("みず")
      expect(cached!.hiraganaWords[0]!.romaji).toBe("mizu")
      expect(cached!.hiraganaWords[0]!.groups).toEqual(["h1", "h2"])
      expect(cached!.hiraganaWords[0]!.meaning).toBe("water")
      expect(cached!.hiraganaWords[0]!.kanji).toBe("水")
    } finally {
      JSON.parse = originalParse
      trimSpy.mockRestore()
    }

    // 2. Legacy compact-v1-bytes envelope remains readable
    const legacyEnvelope: StoredWordsetEnvelope = {
      format: LEGACY_STORED_WORDSET_FORMAT,
      version: 7,
      assetChecksum: fixtureChecksum(compactPayload),
      bytes: compactJsonBytes,
    }
    const hLegacy = harness(false, legacyEnvelope)
    const legacyDecoded = await hLegacy.service.readCache("en")
    expect(legacyDecoded).not.toBeNull()
    expect(legacyDecoded!.version).toBe(7)
    expect(legacyDecoded!.hiraganaWords[0]!.kana).toBe("みず")

    // 3. Corrupted binary envelopes (bad magic, truncated, bad version) are evicted safely
    const corruptCases: Uint8Array[] = [
      new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7]),
      downloaded.envelope.bytes.slice(0, downloaded.envelope.bytes.byteLength - 4),
      (() => {
        const mutated = downloaded.envelope.bytes.slice()
        mutated[0] = 0x00 // corrupt magic
        return mutated
      })(),
      (() => {
        const mutated = downloaded.envelope.bytes.slice()
        new DataView(mutated.buffer).setUint32(4, 99, true) // unsupported binary formatVersion
        return mutated
      })(),
    ]
    for (const badBytes of corruptCases) {
      const hCorrupt = harness(false, {
        format: STORED_WORDSET_FORMAT,
        version: 7,
        assetChecksum: downloaded.envelope.assetChecksum,
        bytes: badBytes,
      } satisfies StoredWordsetEnvelope)
      expect(await hCorrupt.service.readCache("en")).toBeNull()
      expect(hCorrupt.storage.remove).toHaveBeenCalledWith("en")
      expect(hCorrupt.events).toContainEqual(
        expect.objectContaining({ type: "diagnostic", lang: "en", error: expect.objectContaining({ kind: "validation" }) }),
      )
    }
  })
  test.each([16 * 1024, 32 * 1024, 64 * 1024])(
    "streaming a 13,316,472-byte wordset with %i-byte chunks emits at most 100 downloading notifications while transport reports every chunk",
    async chunkSize => {
      const targetBytes = 13_316_472
      const baseJson = JSON.stringify(dataset())
      const paddedJson = baseJson + " ".repeat(targetBytes - new TextEncoder().encode(baseJson).byteLength)
      const payloadBytes = new TextEncoder().encode(paddedJson)
      expect(payloadBytes.byteLength).toBe(targetBytes)

      const digest = await crypto.subtle.digest("SHA-256", payloadBytes)
      const checksum = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("")
      const manifest = fixtureManifest(dataset())
      manifest.datasets.en.bytes = targetBytes
      manifest.datasets.en.checksum = checksum
      manifest.datasets.en.url = `/wordsets/en-${checksum}.json`
      if (manifest.datasets.en.mobile) {
        manifest.datasets.en.mobile.bytes = targetBytes
        manifest.datasets.en.mobile.checksum = checksum
        manifest.datasets.en.mobile.url = `/wordsets/en-mobile-${checksum}.json`
      }

      const chunkedResponse = () => new Response(new ReadableStream<Uint8Array>({
        start(controller) {
          for (let offset = 0; offset < payloadBytes.byteLength; offset += chunkSize) {
            controller.enqueue(payloadBytes.subarray(offset, Math.min(offset + chunkSize, payloadBytes.byteLength)))
          }
          controller.close()
        },
      }))

      // Verify transport.ts keeps its raw per-chunk progress callback contract.
      const rawProgressCalls: Array<[number, number | null]> = []
      await downloadWordsetWithEnvelope(
        async input => String(input).endsWith("manifest.json") ? response(manifest) : chunkedResponse(),
        "en",
        { progress: (received, total) => rawProgressCalls.push([received, total]) },
      )
      const expectedChunks = Math.ceil(targetBytes / chunkSize)
      expect(rawProgressCalls).toHaveLength(expectedChunks + 1)
      expect(rawProgressCalls[0]).toEqual([0, targetBytes])
      expect(rawProgressCalls.at(-1)).toEqual([targetBytes, targetBytes])

      // Verify WordsetAcquisition deduplicates downloading notifications to at most 100 (0..99).
      const h = harness(true)
      h.metadata.mockImplementation(async () => response(manifest))
      h.fetcher.mockImplementation(async () => chunkedResponse())

      await h.service.acquire("en", { consent: true })

      const downloadingStates = h.states.filter(
        (state): state is Extract<AcquisitionState, { status: "downloading" }> => state.status === "downloading",
      )
      expect(downloadingStates.length).toBeLessThanOrEqual(100)
      expect(downloadingStates.length).toBe(100)
      expect(downloadingStates[0]).toEqual({ lang: "en", status: "downloading", received: 0, total: null })

      const percents = downloadingStates.slice(1).map(s => {
        expect(s.total).toBe(targetBytes)
        expect(s.received).toBeGreaterThan(0)
        expect(s.received).toBeLessThanOrEqual(targetBytes)
        return Math.min(99, Math.floor((s.received / s.total!) * 100))
      })
      expect(percents).toEqual(Array.from({ length: 99 }, (_, index) => index + 1))

      // Non-downloading lifecycle transitions remain intact.
      const nonDownloadingStatuses = h.states.filter(s => s.status !== "downloading").map(s => s.status)
      expect(nonDownloadingStatuses).toEqual(["checking-cache", "persisting", "ready"])
    },
  )
})

describe("desktop starter-tier bootstrap and background full upgrade", () => {
  const starterDataset = (version = 1): WordSets => ({
    version,
    hiraganaWords: [{ kana: "あ", romaji: "a", type: "hiragana", groups: ["h1"], meaning: "starter" }],
    katakanaWords: [],
    bothForms: [],
  })
  const fullDataset = (version = 1): WordSets => ({
    version,
    hiraganaWords: [
      { kana: "あ", romaji: "a", type: "hiragana", groups: ["h1"], meaning: "starter" },
      { kana: "みず", romaji: "mizu", type: "hiragana", groups: ["h1", "h2"], meaning: "water" },
    ],
    katakanaWords: [{ kana: "ア", romaji: "a", type: "katakana", groups: ["k1"], meaning: "kata" }],
    bothForms: [],
  })

  test("cold desktop acquire resolves starter tier without waiting for IndexedDB, then upgrades to full in background with a single manifest fetch", async () => {
    const starter = starterDataset()
    const full = fullDataset()
    const manifest = fixtureManifest(full, starter)
    const fullGate = deferred<Response>()
    const fullRequested = deferred<void>()
    const writeGate = deferred<void>()
    const requests: string[] = []
    const entries = new Map<string, unknown>()
    const storage: WordsetStorage = {
      read: mock(async lang => entries.get(lang)),
      write: mock(async (lang, data) => { await writeGate.promise; entries.set(lang, data) }),
      remove: mock(async lang => { entries.delete(lang) }),
    }
    const events: WordsetEvent[] = []
    const updated = deferred<void>()
    const service = new WordsetAcquisition({
      storage,
      mobile: () => false,
      confirmation: () => {},
      fetch: async input => {
        const url = String(input)
        requests.push(url)
        if (url.endsWith("manifest.json")) return response(manifest)
        if (url === manifest.datasets.en.mobile!.url) return response(starter)
        if (url === manifest.datasets.en.url) {
          fullRequested.resolve()
          return fullGate.promise
        }
        throw new Error(`Unexpected URL: ${url}`)
      },
    })
    service.subscribeUpdates(event => {
      events.push(event)
      if (event.type === "tier-upgraded") updated.resolve()
    })

    // Resolves immediately with starter tier before full download or IndexedDB write finish.
    const acquired = await service.acquire("en")
    expect(acquired).toEqual({ ...starter, assetChecksum: manifest.datasets.en.mobile!.checksum })
    expect(service.state("en")).toEqual({ lang: "en", status: "ready", persistence: "memory" })
    expect(storage.write).not.toHaveBeenCalled()

    // Background full-tier upgrade starts without fetching manifest.json a second time.
    await fullRequested.promise
    expect(requests).toEqual([
      "/wordsets/manifest.json",
      manifest.datasets.en.mobile!.url,
      manifest.datasets.en.url,
    ])

    // Concurrent revalidate deduplicates against the in-flight background upgrade.
    const dedupedRevalidate = service.revalidate("en", acquired)
    expect(requests.filter(url => url.endsWith("manifest.json"))).toHaveLength(1)

    // Complete full download and IndexedDB write.
    fullGate.resolve(response(full))
    writeGate.resolve()
    await updated.promise
    await dedupedRevalidate

    expect(requests.filter(url => url.endsWith("manifest.json"))).toHaveLength(1)
    expect(storage.write).toHaveBeenCalledTimes(1)
    expect(service.state("en")).toEqual({ lang: "en", status: "ready", persistence: "durable" })
    expect(events).toContainEqual({ type: "tier-upgraded", lang: "en" })

    const stored = entries.get("en") as StoredWordsetEnvelope
    expect(stored.assetChecksum).toBe(manifest.datasets.en.checksum)
    expect(decodeWordsetEnvelope(stored)).toEqual({ ...full, assetChecksum: manifest.datasets.en.checksum })
    expect(await service.acquire("en")).toEqual({ ...full, assetChecksum: manifest.datasets.en.checksum })
  })

  test("background full-tier upgrade failure emits a non-blocking diagnostic event and keeps starter session playable", async () => {
    const starter = starterDataset()
    const full = fullDataset()
    const manifest = fixtureManifest(full, starter)
    const diagnostic = deferred<WordsetEvent>()
    const entries = new Map<string, unknown>()
    const service = new WordsetAcquisition({
      storage: {
        read: async lang => entries.get(lang),
        write: async (lang, data) => { entries.set(lang, data) },
        remove: async lang => { entries.delete(lang) },
      },
      mobile: () => false,
      confirmation: () => {},
      fullTierRetryDelays: [],
      fetch: async input => {
        const url = String(input)
        if (url.endsWith("manifest.json")) return response(manifest)
        if (url === manifest.datasets.en.mobile!.url) return response(starter)
        if (url === manifest.datasets.en.url) throw new TypeError("network offline")
        throw new Error(`Unexpected URL: ${url}`)
      },
    })
    service.subscribeUpdates(event => {
      if (event.type === "diagnostic") diagnostic.resolve(event)
    })

    const acquired = await service.acquire("en")
    expect(acquired).toEqual({ ...starter, assetChecksum: manifest.datasets.en.mobile!.checksum })

    const diagEvent = await diagnostic.promise
    expect(diagEvent).toMatchObject({ type: "diagnostic", lang: "en", error: { kind: "network" } })
    expect(service.state("en")).toEqual({ lang: "en", status: "ready", persistence: "memory" })
    expect(await service.acquire("en")).toEqual({ ...starter, assetChecksum: manifest.datasets.en.mobile!.checksum })
  })

  test("background full-tier upgrade retries in the same session after a failed download", async () => {
    const starter = starterDataset()
    const full = fullDataset()
    const manifest = fixtureManifest(full, starter)
    const entries = new Map<string, unknown>()
    const upgraded = deferred<void>()
    let fullAttempts = 0
    const service = new WordsetAcquisition({
      storage: {
        read: async lang => entries.get(lang),
        write: async (lang, data) => { entries.set(lang, data) },
        remove: async lang => { entries.delete(lang) },
      },
      mobile: () => false,
      confirmation: () => {},
      fullTierRetryDelays: [0, 0],
      fetch: async input => {
        const url = String(input)
        if (url.endsWith("manifest.json")) return response(manifest)
        if (url === manifest.datasets.en.mobile!.url) return response(starter)
        if (url === manifest.datasets.en.url) {
          fullAttempts++
          if (fullAttempts < 3) throw new TypeError("network offline")
          return response(full)
        }
        throw new Error(`Unexpected URL: ${url}`)
      },
    })
    service.subscribeUpdates(event => {
      if (event.type === "tier-upgraded") upgraded.resolve()
    })

    expect(await service.acquire("en")).toEqual({ ...starter, assetChecksum: manifest.datasets.en.mobile!.checksum })
    await upgraded.promise

    expect(fullAttempts).toBe(3)
    expect(service.state("en")).toEqual({ lang: "en", status: "ready", persistence: "durable" })
    expect(await service.acquire("en")).toEqual({ ...full, assetChecksum: manifest.datasets.en.checksum })
  })

  test("background full-tier retries re-read the manifest after a deploy retires the captured full URL", async () => {
    const v1 = fixtureManifest(fullDataset(1), starterDataset(1))
    const v2 = fixtureManifest(fullDataset(2), starterDataset(2))
    const upgraded = deferred<void>()
    const fullUrls: string[] = []
    let deployed = false
    const service = new WordsetAcquisition({
      storage: { read: async () => undefined, write: async () => {}, remove: async () => {} },
      mobile: () => false,
      confirmation: () => {},
      fullTierRetryDelays: [0, 0],
      fetch: async input => {
        const url = String(input)
        if (url.endsWith("manifest.json")) return response(deployed ? v2 : v1)
        if (url === v1.datasets.en.mobile!.url) { deployed = true; return response(starterDataset(1)) }
        if (url === v1.datasets.en.url || url === v2.datasets.en.url) fullUrls.push(url)
        if (url === v2.datasets.en.url) return response(fullDataset(2))
        return new Response("not found", { status: 404 })
      },
    })
    service.subscribeUpdates(event => {
      if (event.type === "tier-upgraded") upgraded.resolve()
    })

    await service.acquire("en")
    await upgraded.promise

    expect(fullUrls).toEqual([v1.datasets.en.url, v2.datasets.en.url])
    expect(service.state("en")).toEqual({ lang: "en", status: "ready", persistence: "durable" })
    expect(await service.acquire("en")).toEqual({ ...fullDataset(2), assetChecksum: v2.datasets.en.checksum })
  })

  test("background full-tier retries fall back to the captured entry when the manifest refresh fails", async () => {
    const manifest = fixtureManifest(fullDataset(), starterDataset())
    const upgraded = deferred<void>()
    let manifestFetches = 0
    let fullAttempts = 0
    const service = new WordsetAcquisition({
      storage: { read: async () => undefined, write: async () => {}, remove: async () => {} },
      mobile: () => false,
      confirmation: () => {},
      fullTierRetryDelays: [0],
      fetch: async input => {
        const url = String(input)
        if (url.endsWith("manifest.json")) {
          manifestFetches++
          if (manifestFetches > 1) throw new TypeError("network offline")
          return response(manifest)
        }
        if (url === manifest.datasets.en.mobile!.url) return response(starterDataset())
        if (url === manifest.datasets.en.url) {
          fullAttempts++
          if (fullAttempts === 1) throw new TypeError("network offline")
          return response(fullDataset())
        }
        throw new Error(`Unexpected URL: ${url}`)
      },
    })
    service.subscribeUpdates(event => {
      if (event.type === "tier-upgraded") upgraded.resolve()
    })

    await service.acquire("en")
    await upgraded.promise

    expect(manifestFetches).toBe(2)
    expect(fullAttempts).toBe(2)
  })

  test("background full-tier upgrade stops retrying once the retry budget is spent", async () => {
    const starter = starterDataset()
    const full = fullDataset()
    const manifest = fixtureManifest(full, starter)
    const diagnostics: WordsetEvent[] = []
    let fullAttempts = 0
    const service = new WordsetAcquisition({
      storage: { read: async () => undefined, write: async () => {}, remove: async () => {} },
      mobile: () => false,
      confirmation: () => {},
      fullTierRetryDelays: [0, 0],
      fetch: async input => {
        const url = String(input)
        if (url.endsWith("manifest.json")) return response(manifest)
        if (url === manifest.datasets.en.mobile!.url) return response(starter)
        if (url === manifest.datasets.en.url) { fullAttempts++; throw new TypeError("network offline") }
        throw new Error(`Unexpected URL: ${url}`)
      },
    })
    service.subscribeUpdates(event => { if (event.type === "diagnostic") diagnostics.push(event) })

    await service.acquire("en")
    await new Promise(resolve => setTimeout(resolve, 50))

    expect(fullAttempts).toBe(3)
    expect(diagnostics).toHaveLength(3)
    expect(service.state("en")).toEqual({ lang: "en", status: "ready", persistence: "memory" })
    expect(await service.acquire("en")).toEqual({ ...starter, assetChecksum: manifest.datasets.en.mobile!.checksum })
  })

  test("a manual update to the full tier cancels pending background retries", async () => {
    const starter = starterDataset()
    const full = fullDataset()
    const manifest = fixtureManifest(full, starter)
    let failFull = true
    let fullAttempts = 0
    const service = new WordsetAcquisition({
      storage: { read: async () => undefined, write: async () => {}, remove: async () => {} },
      mobile: () => false,
      confirmation: () => {},
      fullTierRetryDelays: [20],
      fetch: async input => {
        const url = String(input)
        if (url.endsWith("manifest.json")) return response(manifest)
        if (url === manifest.datasets.en.mobile!.url) return response(starter)
        if (url === manifest.datasets.en.url) {
          fullAttempts++
          if (failFull) throw new TypeError("network offline")
          return response(full)
        }
        throw new Error(`Unexpected URL: ${url}`)
      },
    })

    await service.acquire("en")
    while (fullAttempts < 1) await new Promise(resolve => setTimeout(resolve, 1))
    failFull = false
    await service.update("en")
    expect(fullAttempts).toBe(2)
    await new Promise(resolve => setTimeout(resolve, 60))
    expect(fullAttempts).toBe(2)
  })

  test("background full-tier upgrade keeps the full tier in memory when IndexedDB rejects the write", async () => {
    const starter = starterDataset()
    const full = fullDataset()
    const manifest = fixtureManifest(full, starter)
    const events: WordsetEvent[] = []
    const upgraded = deferred<void>()
    const service = new WordsetAcquisition({
      storage: {
        read: async () => undefined,
        write: async () => { throw new DOMException("quota", "QuotaExceededError") },
        remove: async () => {},
      },
      mobile: () => false,
      confirmation: () => {},
      fetch: async input => {
        const url = String(input)
        if (url.endsWith("manifest.json")) return response(manifest)
        if (url === manifest.datasets.en.mobile!.url) return response(starter)
        if (url === manifest.datasets.en.url) return response(full)
        throw new Error(`Unexpected URL: ${url}`)
      },
    })
    service.subscribeUpdates(event => {
      events.push(event)
      if (event.type === "tier-upgraded") upgraded.resolve()
    })

    await service.acquire("en")
    await upgraded.promise

    expect(events).toContainEqual(expect.objectContaining({ type: "diagnostic", lang: "en", error: expect.objectContaining({ kind: "storage" }) }))
    expect(events.some(event => event.type === "updated")).toBe(false)
    expect(service.state("en")).toMatchObject({ lang: "en", status: "ready", persistence: "memory" })
    expect(await service.acquire("en")).toEqual({ ...full, assetChecksum: manifest.datasets.en.checksum })
  })

  test("desktop revalidate distinguishes a persisted starter-tier cache from full tier and upgrades on return visit", async () => {
    const starter = starterDataset()
    const full = fullDataset()
    const manifest = fixtureManifest(full, starter)
    const starterEnvelope = createWordsetEnvelope({ ...starter, assetChecksum: manifest.datasets.en.mobile!.checksum })
    const entries = new Map<string, unknown>([["en", starterEnvelope]])
    const requests: string[] = []
    const updated = deferred<void>()
    const service = new WordsetAcquisition({
      storage: {
        read: async lang => entries.get(lang),
        write: async (lang, data) => { entries.set(lang, data) },
        remove: async lang => { entries.delete(lang) },
      },
      mobile: () => false,
      confirmation: () => {},
      fetch: async input => {
        const url = String(input)
        requests.push(url)
        if (url.endsWith("manifest.json")) return response(manifest)
        if (url === manifest.datasets.en.url) return response(full)
        throw new Error(`Unexpected URL: ${url}`)
      },
    })
    service.subscribeUpdates(event => {
      if (event.type === "updated") updated.resolve()
    })

    // Return visit hits persisted starter cache immediately and upgrades to full in background.
    const cached = await service.acquire("en")
    expect(cached).toEqual({ ...starter, assetChecksum: manifest.datasets.en.mobile!.checksum })
    expect(service.state("en")).toEqual({ lang: "en", status: "ready", persistence: "durable" })

    await updated.promise
    expect(requests).toEqual(["/wordsets/manifest.json", manifest.datasets.en.url])
    expect(await service.acquire("en")).toEqual({ ...full, assetChecksum: manifest.datasets.en.checksum })
    expect((entries.get("en") as StoredWordsetEnvelope).assetChecksum).toBe(manifest.datasets.en.checksum)

    // Subsequent revalidation with full checksum does not re-download.
    const countBefore = requests.length
    await service.revalidate("en", { ...full, assetChecksum: manifest.datasets.en.checksum })
    expect(requests.slice(countBefore)).toEqual(["/wordsets/manifest.json"])
  })

  test("mobile parity: mobile requires consent, verifies persistence, and never upgrades to full tier", async () => {
    const starter = starterDataset()
    const full = fullDataset()
    const manifest = fixtureManifest(full, starter)
    const requests: string[] = []
    const entries = new Map<string, unknown>()
    const confirmation = mock((_lang: string, _confirmed: boolean) => {})
    const service = new WordsetAcquisition({
      storage: {
        read: async lang => entries.get(lang),
        write: async (lang, data) => { entries.set(lang, data) },
        remove: async lang => { entries.delete(lang) },
      },
      mobile: () => true,
      confirmation,
      fetch: async input => {
        const url = String(input)
        requests.push(url)
        if (url.endsWith("manifest.json")) return response(manifest)
        if (url === manifest.datasets.en.mobile!.url) return response(starter)
        throw new Error(`Mobile requested unexpected URL: ${url}`)
      },
    })

    const acquired = await service.acquire("en")
    await new Promise(resolve => setTimeout(resolve, 10))

    expect(acquired).toEqual({ ...starter, assetChecksum: manifest.datasets.en.mobile!.checksum })
    expect(requests).toEqual(["/wordsets/manifest.json", manifest.datasets.en.mobile!.url])
    expect(requests).not.toContain(manifest.datasets.en.url)
    expect(confirmation).toHaveBeenCalledWith("en", true)
    expect(service.state("en")).toEqual({ lang: "en", status: "ready", persistence: "durable" })

    // Verify Save-Data blocks cold mobile download until consent is granted
    entries.clear()
    requests.length = 0
    const meteredService = new WordsetAcquisition({
      storage: {
        read: async lang => entries.get(lang),
        write: async (lang, data) => { entries.set(lang, data) },
        remove: async lang => { entries.delete(lang) },
      },
      mobile: () => true,
      saveData: () => true,
      confirmation,
      fetch: async input => {
        const url = String(input)
        requests.push(url)
        if (url.endsWith("manifest.json")) return response(manifest)
        if (url === manifest.datasets.en.mobile!.url) return response(starter)
        throw new Error(`Mobile requested unexpected URL: ${url}`)
      },
    })

    await expect(meteredService.acquire("en")).rejects.toBeInstanceOf(ConsentRequired)
    expect(requests).toEqual([])
    const consented = await meteredService.acquire("en", { consent: true })
    expect(consented).toEqual({ ...starter, assetChecksum: manifest.datasets.en.mobile!.checksum })
    expect(requests).toEqual(["/wordsets/manifest.json", manifest.datasets.en.mobile!.url])
  })

  test("mobile persistValidated reuses the shared kana-words IndexedDB connection across write and verify", async () => {
    const originalIndexedDb = globalThis.indexedDB
    const storeMap = new Map<string, unknown>()
    let openCalls = 0
    let closeCalls = 0
    const transactions: IDBTransactionMode[] = []

    const createMockDb = (): IDBDatabase => {
      const db = {
        objectStoreNames: { contains: () => true },
        onversionchange: null,
        onclose: null,
        onerror: null,
        close: () => { closeCalls++ },
        transaction: (_storeName: string, mode: IDBTransactionMode) => {
          transactions.push(mode)
          const tx = {
            error: null,
            oncomplete: null as ((ev: Event) => void) | null,
            onerror: null as ((ev: Event) => void) | null,
            onabort: null as ((ev: Event) => void) | null,
            abort: () => { tx.onabort?.(new Event("abort")) },
            objectStore: () => ({
              get: (key: string) => {
                const req = { result: storeMap.get(key), error: null, onsuccess: null, onerror: null } as unknown as IDBRequest
                queueMicrotask(() => {
                  ;(req as unknown as { onsuccess: ((ev: Event) => void) | null }).onsuccess?.(new Event("success"))
                })
                return req
              },
              put: (value: unknown, key: string) => {
                storeMap.set(key, value)
                const req = { result: key, error: null, onsuccess: null, onerror: null } as unknown as IDBRequest
                queueMicrotask(() => {
                  ;(req as unknown as { onsuccess: ((ev: Event) => void) | null }).onsuccess?.(new Event("success"))
                })
                return req
              },
              delete: (key: string) => {
                storeMap.delete(key)
                const req = { result: undefined, error: null, onsuccess: null, onerror: null } as unknown as IDBRequest
                queueMicrotask(() => {
                  ;(req as unknown as { onsuccess: ((ev: Event) => void) | null }).onsuccess?.(new Event("success"))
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
        },
      }
      return db as unknown as IDBDatabase
    }

    const fakeIndexedDb = {
      open: () => {
        openCalls++
        const req = {
          result: createMockDb(),
          error: null,
          onblocked: null as ((ev: Event) => void) | null,
          onupgradeneeded: null as ((ev: Event) => void) | null,
          onsuccess: null as ((ev: Event) => void) | null,
          onerror: null as ((ev: Event) => void) | null,
        }
        queueMicrotask(() => {
          req.onsuccess?.(new Event("success"))
        })
        return req as unknown as IDBOpenDBRequest
      },
    }

    resetDbConnection()
    Object.defineProperty(globalThis, "indexedDB", { value: fakeIndexedDb, configurable: true, writable: true })

    try {
      const confirmation = mock((_lang: string, _confirmed: boolean) => {})
      const service = new WordsetAcquisition({
        storage: indexedDbStorage,
        fetch: async () => response(),
        mobile: () => true,
        confirmation,
      })

      // Cold start: write + verifyMobilePersistence (read) share 1 open total.
      await service.prime("en", dataset())
      expect(openCalls).toBe(1)
      expect(closeCalls).toBe(0)
      expect(transactions).toEqual(["readwrite", "readonly"])
      expect(confirmation).toHaveBeenCalledWith("en", true)

      // Active shared connection: subsequent persistValidated executes 0 additional opens.
      await openDb()
      const opensBefore = openCalls
      await service.prime("es", dataset())
      expect(openCalls - opensBefore).toBe(0)
      expect(closeCalls).toBe(0)
      expect(transactions).toEqual(["readwrite", "readonly", "readwrite", "readonly"])
    } finally {
      resetDbConnection()
      Object.defineProperty(globalThis, "indexedDB", { value: originalIndexedDb, configurable: true, writable: true })
    }
  })
})

describe("manifest coordination", () => {
  test("deduplicates concurrent getMetadata calls and isolates per-caller AbortSignals", async () => {
    const manifest = fixtureManifest(dataset(), { version: 1 })
    const gate = deferred<Response>()
    const signals: Array<AbortSignal | undefined> = []
    const fetchMock = mock<WordsetFetch>(async (_input, init) => {
      signals.push(init?.signal ?? undefined)
      return gate.promise
    })
    const service = new WordsetAcquisition({
      storage: { read: async () => undefined, write: async () => {}, remove: async () => {} },
      fetch: fetchMock,
      mobile: () => true,
      confirmation: () => {},
    })

    const c1 = new AbortController()
    const c2 = new AbortController()
    const p1 = service.getMetadata("en", "mobile", c1.signal)
    const p2 = service.getMetadata("es", "full", c2.signal)
    await Promise.resolve()
    expect(fetchMock).toHaveBeenCalledTimes(1)

    // Aborting one caller rejects only that caller and keeps the shared fetch alive.
    c1.abort()
    await expect(p1).rejects.toMatchObject({ name: "AbortError" })
    expect(signals[0]?.aborted).toBe(false)

    gate.resolve(response(manifest))
    const resolved = await p2
    expect(resolved).toEqual(manifest.datasets.es)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  test("aborts underlying manifest fetch when all active callers abort", async () => {
    const signals: Array<AbortSignal | undefined> = []
    const fetchMock = mock<WordsetFetch>((_input, init) => {
      signals.push(init?.signal ?? undefined)
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason))
      })
    })
    const service = new WordsetAcquisition({
      storage: { read: async () => undefined, write: async () => {}, remove: async () => {} },
      fetch: fetchMock,
      mobile: () => true,
      confirmation: () => {},
    })

    const c1 = new AbortController()
    const c2 = new AbortController()
    const p1 = service.getMetadata("en", "mobile", c1.signal)
    const p2 = service.getMetadata("en", "mobile", c2.signal)
    await Promise.resolve()
    expect(fetchMock).toHaveBeenCalledTimes(1)

    c1.abort()
    await expect(p1).rejects.toMatchObject({ name: "AbortError" })
    expect(signals[0]?.aborted).toBe(false)

    c2.abort()
    await expect(p2).rejects.toMatchObject({ name: "AbortError" })
    expect(signals[0]?.aborted).toBe(true)
  })

  test("clears failed manifest promises immediately so retries issue a fresh request", async () => {
    const manifest = fixtureManifest(dataset())
    const fetchMock = mock<WordsetFetch>()
      .mockImplementationOnce(async () => new Response(null, { status: 503 }))
      .mockImplementationOnce(async () => response(manifest))
    const service = new WordsetAcquisition({
      storage: { read: async () => undefined, write: async () => {}, remove: async () => {} },
      fetch: fetchMock,
      mobile: () => true,
      confirmation: () => {},
    })

    await expect(service.getMetadata("en", "mobile")).rejects.toMatchObject({ kind: "http" })
    expect(service.peekMetadata("en", "mobile")).toBeNull()
    expect(await service.getMetadata("en", "mobile")).toEqual(manifest.datasets.en)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  test("reuses cached manifest across getMetadata and mobile acquire within TTL and refreshes after expiration", async () => {
    const sample = dataset()
    const manifest = fixtureManifest(sample)
    let clock = 1_000
    const entries = new Map<string, unknown>()
    const manifestCalls = mock(async () => response(manifest))
    const assetCalls = mock(async () => response(sample))
    const service = new WordsetAcquisition({
      storage: {
        read: async lang => entries.get(lang),
        write: async (lang, value) => { entries.set(lang, value) },
        remove: async lang => { entries.delete(lang) },
      },
      fetch: async input => String(input).endsWith("manifest.json") ? manifestCalls() : assetCalls(),
      mobile: () => true,
      confirmation: () => {},
      now: () => clock,
      manifestCacheTtlMs: 5_000,
    })

    // First metadata lookup populates cache.
    await service.getMetadata("en", "mobile")
    expect(manifestCalls).toHaveBeenCalledTimes(1)
    expect(service.peekMetadata("es", "mobile")).toEqual(manifest.datasets.es)

    // Mobile download within TTL reuses cached manifest without a second fetch.
    clock += 2_000
    await service.acquire("en", { consent: true })
    expect(manifestCalls).toHaveBeenCalledTimes(1)
    expect(assetCalls).toHaveBeenCalledTimes(1)

    // Once TTL expires, peekMetadata returns null and getMetadata fetches fresh manifest.
    clock += 4_000
    expect(service.peekMetadata("en", "mobile")).toBeNull()
    await service.getMetadata("en", "mobile")
    expect(manifestCalls).toHaveBeenCalledTimes(2)
  })

  test("invalidates cached manifest on download failure so retry fetches a fresh manifest", async () => {
    const sample = dataset()
    const brokenBody = "{"
    const brokenDigest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(brokenBody))
    const brokenChecksum = Array.from(new Uint8Array(brokenDigest), b => b.toString(16).padStart(2, "0")).join("")
    const brokenManifest = fixtureManifest(sample)
    brokenManifest.datasets.en.bytes = brokenBody.length
    brokenManifest.datasets.en.checksum = brokenChecksum
    brokenManifest.datasets.en.url = `/wordsets/en-${brokenChecksum}.json`
    const validManifest = fixtureManifest(sample)

    let downloads = 0
    const entries = new Map<string, unknown>()
    const manifestCalls = mock(async () => response(downloads === 0 ? brokenManifest : validManifest))
    const assetCalls = mock(async () => {
      downloads++
      return downloads === 1 ? new Response(brokenBody) : response(sample)
    })
    const service = new WordsetAcquisition({
      storage: {
        read: async lang => entries.get(lang),
        write: async (lang, value) => { entries.set(lang, value) },
        remove: async lang => { entries.delete(lang) },
      },
      fetch: async input => String(input).endsWith("manifest.json") ? manifestCalls() : assetCalls(),
      mobile: () => true,
      confirmation: () => {},
    })

    // Consent modal populates the manifest cache with the initially broken manifest.
    await service.getMetadata("en", "mobile")
    expect(manifestCalls).toHaveBeenCalledTimes(1)

    // First download fails JSON parsing and invalidates the cached manifest.
    await expect(service.acquire("en", { consent: true })).rejects.toMatchObject({ kind: "parse" })
    expect(manifestCalls).toHaveBeenCalledTimes(1)
    expect(service.peekMetadata("en", "mobile")).toBeNull()

    // Retry fetches a fresh manifest and succeeds.
    const acquired = await service.acquire("en", { consent: true })
    expect(acquired).toEqual({ ...sample, assetChecksum: validManifest.datasets.en.checksum })
    expect(manifestCalls).toHaveBeenCalledTimes(2)
    expect(assetCalls).toHaveBeenCalledTimes(2)
  })
})
