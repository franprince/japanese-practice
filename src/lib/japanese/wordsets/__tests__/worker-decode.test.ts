import { describe, expect, mock, spyOn, test } from "bun:test"
import { WordsetAcquisition } from "../acquisition"
import {
  compactWordPrototype,
  COMPACT_WORDSET_BINARY_FORMAT,
  COMPACT_WORDSET_V2_FORMAT,
  decodeBinaryWordset,
  decodeCompactWordset,
  decodeCompactWordsetForTransfer,
  encodeBinaryWordset,
  encodeCompactWordset,
  hasLazyDerivedBothForms,
  hasLazyDerivedGroups,
  restoreTransferWord,
} from "../compact"
import type { StoredWordsetEnvelope, WordsetEvent, WordsetFetch, WordsetStorage, WordSets } from "../contracts"
import type { WorkerRequest, WorkerResponse } from "../decode.worker"
import { WordsetError } from "../errors"
import {
  createWordsetEnvelope,
  decodeDownloadedBytesForTransfer,
  decodeWordsetEnvelopeForTransfer,
  LEGACY_STORED_WORDSET_FORMAT,
} from "../storage"
import { createWorkerWordsetDecoder, decodeDownloadedBytesSync, type WordsetDecoder } from "../worker-client"
import { fixtureChecksum, fixtureManifest } from "@/test/wordset-fixture"
import { readReviewDeck, saveReviewItem } from "@/lib/review-deck"
import { readFileSync } from "node:fs"

const legacyEnvelope = (sample: WordSets): StoredWordsetEnvelope => ({
  format: LEGACY_STORED_WORDSET_FORMAT,
  version: sample.version,
  ...(sample.assetChecksum !== undefined ? { assetChecksum: sample.assetChecksum } : {}),
  bytes: new TextEncoder().encode(JSON.stringify(encodeCompactWordset(sample))),
})

const sampleWordset = (version = 1): WordSets => ({
  version,
  hiraganaWords: [
    { kana: "あ", romaji: "a", type: "hiragana", groups: ["h1"], meaning: "a" },
    { kana: "い", romaji: "i", type: "hiragana", groups: ["h1"], meaning: "i" },
  ],
  katakanaWords: [
    { kana: "ア", romaji: "a", type: "katakana", groups: ["k1"], meaning: "a" },
  ],
  bothForms: [
    { kana: "ア", romaji: "a", type: "katakana", groups: ["k1"], meaning: "a" },
  ],
})

class FakeWorker {
  static instances: FakeWorker[] = []
  onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null = null
  onerror: ((event: ErrorEvent) => void) | null = null
  onmessageerror: ((event: MessageEvent) => void) | null = null
  terminated = false
  sent: Array<{ message: WorkerRequest; transfer?: Transferable[] }> = []

  constructor(private autoReady = true) {
    FakeWorker.instances.push(this)
    if (autoReady) {
      queueMicrotask(() => {
        if (!this.terminated) {
          this.emitMessage({ type: "ready" })
        }
      })
    }
  }

  postMessage(message: WorkerRequest, transfer?: Transferable[]) {
    this.sent.push({ message, transfer })
  }

  terminate() {
    this.terminated = true
  }

  emitMessage(data: WorkerResponse) {
    this.onmessage?.({ data } as MessageEvent<WorkerResponse>)
  }

  emitError(message = "worker failed") {
    this.onerror?.({ message, preventDefault() {} } as unknown as ErrorEvent)
  }

  emitMessageError() {
    this.onmessageerror?.({} as MessageEvent)
  }
}

describe("createWorkerWordsetDecoder", () => {
  test("performs ready handshake, transfers full ArrayBuffer, and decodes legacy envelope and download responses", async () => {
    FakeWorker.instances = []
    const decoder = createWorkerWordsetDecoder({ createWorker: () => new FakeWorker() as unknown as Worker })
    const sample = { ...sampleWordset(2), assetChecksum: fixtureChecksum(sampleWordset(2)) }
    const envelope = legacyEnvelope(sample)

    const envelopePromise = decoder.decodeEnvelope(envelope)
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(FakeWorker.instances).toHaveLength(1)
    const worker = FakeWorker.instances[0]!
    expect(worker.sent).toHaveLength(1)
    expect(worker.sent[0]?.message).toMatchObject({
      type: "decode-envelope",
      format: LEGACY_STORED_WORDSET_FORMAT,
      version: 2,
      assetChecksum: sample.assetChecksum,
    })
    expect(worker.sent[0]?.transfer).toEqual([envelope.bytes.buffer])

    worker.emitMessage({
      type: "result",
      id: worker.sent[0]!.message.id,
      ok: true,
      data: sample,
    })
    expect(await envelopePromise).toEqual(sample)

    // Download decode with subarray slice does NOT transfer the shared underlying ArrayBuffer.
    const compactBytes = new TextEncoder().encode(JSON.stringify(encodeCompactWordset(sampleWordset(3))))
    const padded = new Uint8Array(compactBytes.byteLength + 8)
    padded.set(compactBytes, 4)
    const slice = padded.subarray(4, 4 + compactBytes.byteLength)
    const checksum = fixtureChecksum(encodeCompactWordset(sampleWordset(3)))

    const downloadPromise = decoder.decodeDownloadedBytes(slice, { version: 3, checksum })
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(worker.sent).toHaveLength(2)
    expect(worker.sent[1]?.message).toMatchObject({
      type: "decode-download",
      expectedVersion: 3,
      checksum,
    })
    expect(worker.sent[1]?.transfer).toEqual([])

    const expected = decodeDownloadedBytesSync(compactBytes, { version: 3, checksum })
    worker.emitMessage({
      type: "result",
      id: worker.sent[1]!.message.id,
      ok: true,
      data: expected.data,
      envelope: expected.envelope,
    })
    expect(await downloadPromise).toEqual(expected)
    decoder.terminate()
  })

  test("hydrates transferable binaryBuffer responses directly without chunked assembly", async () => {
    FakeWorker.instances = []
    const decoder = createWorkerWordsetDecoder({ createWorker: () => new FakeWorker() as unknown as Worker })
    const sample = { ...sampleWordset(4), assetChecksum: fixtureChecksum(sampleWordset(4)) }
    const envelope = legacyEnvelope(sample)

    const pending = decoder.decodeEnvelope(envelope)
    await new Promise(resolve => setTimeout(resolve, 0))
    const worker = FakeWorker.instances[0]!
    const id = worker.sent[0]!.message.id
    const binaryBytes = encodeBinaryWordset(sample)

    worker.emitMessage({
      type: "result",
      id,
      ok: true,
      binaryBuffer: binaryBytes.buffer as ArrayBuffer,
    })

    expect(await pending).toEqual(sample)
    decoder.terminate()
  })

  test("fast-paths compact-bin-v1 envelopes without spawning a worker", async () => {
    FakeWorker.instances = []
    const decoder = createWorkerWordsetDecoder({ createWorker: () => new FakeWorker() as unknown as Worker })
    const sample = { ...sampleWordset(6), assetChecksum: fixtureChecksum(sampleWordset(6)) }
    const envelope = createWordsetEnvelope(sample)
    expect(envelope.format).toBe(COMPACT_WORDSET_BINARY_FORMAT)

    const decoded = await decoder.decodeEnvelope(envelope)
    expect(decoded).toEqual(sample)
    expect(FakeWorker.instances).toHaveLength(0)
    decoder.terminate()
  })

  test("maps worker error responses to WordsetError with exact failure kind", async () => {
    FakeWorker.instances = []
    const decoder = createWorkerWordsetDecoder({ createWorker: () => new FakeWorker() as unknown as Worker })
    const bytes = new TextEncoder().encode("{")
    const pending = decoder.decodeDownloadedBytes(bytes, { version: 1, checksum: "a".repeat(64) })
    await new Promise(resolve => setTimeout(resolve, 0))
    const worker = FakeWorker.instances[0]!
    worker.emitMessage({
      type: "result",
      id: worker.sent[0]!.message.id,
      ok: false,
      errorKind: "parse",
      message: "Unexpected end of JSON input",
    })

    await expect(pending).rejects.toBeInstanceOf(WordsetError)
    await expect(pending).rejects.toMatchObject({ kind: "parse" })
    decoder.terminate()
  })

  test("falls back synchronously when worker fails to initialize before ready without detaching bytes", async () => {
    FakeWorker.instances = []
    const decoder = createWorkerWordsetDecoder({
      createWorker: () => {
        const w = new FakeWorker(false)
        queueMicrotask(() => w.emitError("CSP blocked worker"))
        return w as unknown as Worker
      },
    })
    const sample = { ...sampleWordset(5), assetChecksum: fixtureChecksum(sampleWordset(5)) }
    const envelope = legacyEnvelope(sample)

    const result = await decoder.decodeEnvelope(envelope)
    expect(result).toEqual(sample)
    expect(FakeWorker.instances[0]?.terminated).toBe(true)
    expect(FakeWorker.instances[0]?.sent).toHaveLength(0)

    // Subsequent calls bypass the disabled worker immediately.
    const second = await decoder.decodeEnvelope(envelope)
    expect(second).toEqual(sample)
    expect(FakeWorker.instances).toHaveLength(1)
  })

  test("falls back synchronously when Worker constructor throws", async () => {
    const decoder = createWorkerWordsetDecoder({
      createWorker: () => { throw new Error("Workers disabled") },
    })
    const sample = sampleWordset(1)
    const envelope = legacyEnvelope(sample)
    expect(await decoder.decodeEnvelope(envelope)).toEqual(sample)
  })

  test("recovers from mid-flight worker crashes by terminating and spawning a fresh worker on retry", async () => {
    FakeWorker.instances = []
    const decoder = createWorkerWordsetDecoder({ createWorker: () => new FakeWorker() as unknown as Worker })
    const sample = sampleWordset(1)
    const envelope = legacyEnvelope(sample)

    const first = decoder.decodeEnvelope(envelope)
    await new Promise(resolve => setTimeout(resolve, 0))
    const w1 = FakeWorker.instances[0]!
    w1.emitError("OOM crash")
    await expect(first).rejects.toMatchObject({ kind: "storage" })
    expect(w1.terminated).toBe(true)

    const second = decoder.decodeEnvelope(legacyEnvelope(sample))
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(FakeWorker.instances).toHaveLength(2)
    const w2 = FakeWorker.instances[1]!
    w2.emitMessage({ type: "result", id: w2.sent[0]!.message.id, ok: true, data: sample })
    expect(await second).toEqual(sample)
    decoder.terminate()
  })

  test("supports AbortSignal cancellation without breaking concurrent requests", async () => {
    FakeWorker.instances = []
    const decoder = createWorkerWordsetDecoder({ createWorker: () => new FakeWorker() as unknown as Worker })
    const sample1 = sampleWordset(1)
    const sample2 = sampleWordset(2)
    const controller = new AbortController()

    const abortedPromise = decoder.decodeEnvelope(legacyEnvelope(sample1), controller.signal)
    const keptPromise = decoder.decodeEnvelope(legacyEnvelope(sample2))
    await new Promise(resolve => setTimeout(resolve, 0))
    const worker = FakeWorker.instances[0]!
    expect(worker.sent).toHaveLength(2)

    controller.abort()
    await expect(abortedPromise).rejects.toMatchObject({ name: "AbortError" })
    expect(worker.terminated).toBe(false)

    const keptSent = worker.sent.find(
      item => item.message.type === "decode-envelope" && item.message.version === 2,
    )
    expect(keptSent).toBeDefined()
    worker.emitMessage({ type: "result", id: keptSent!.message.id, ok: true, data: sample2 })
    expect(await keptPromise).toEqual(sample2)
    decoder.terminate()
  })
})

describe("WordsetAcquisition worker decoder delegation", () => {
  test("delegates readCache, cold acquire, revalidate, and update to the injected async decoder", async () => {
    const v1 = sampleWordset(1)
    const v2 = sampleWordset(2)
    const v3 = sampleWordset(3)
    const compactV1 = encodeCompactWordset(v1)
    const compactV2 = encodeCompactWordset(v2)
    const compactV3 = encodeCompactWordset(v3)
    let currentAsset: { version: number } = compactV1

    const entries = new Map<string, unknown>()
    const storage: WordsetStorage = {
      read: mock(async lang => entries.get(lang)),
      write: mock(async (lang, data) => { entries.set(lang, data) }),
      remove: mock(async lang => { entries.delete(lang) }),
    }
    const fetchMock: WordsetFetch = async input =>
      String(input).endsWith("manifest.json")
        ? new Response(JSON.stringify(fixtureManifest(currentAsset)))
        : new Response(JSON.stringify(currentAsset))

    const decodeEnvelope = mock(async (envelope: StoredWordsetEnvelope) => {
      await Promise.resolve()
      return { ...v1, assetChecksum: envelope.assetChecksum }
    })
    const decodeDownloadedBytes = mock(async (bytes: Uint8Array, meta: { version: number; checksum: string }) => {
      await Promise.resolve()
      return decodeDownloadedBytesSync(bytes, meta)
    })
    const decoder: WordsetDecoder = { decodeEnvelope, decodeDownloadedBytes }
    const events: WordsetEvent[] = []
    const service = new WordsetAcquisition({
      storage,
      fetch: fetchMock,
      mobile: () => false,
      confirmation: () => {},
      decoder,
    })
    service.subscribeUpdates(event => events.push(event))

    // 1. Cold acquire delegates download decoding to async decoder
    const acquired = await service.acquire("en")
    expect(acquired.version).toBe(1)
    expect(decodeDownloadedBytes).toHaveBeenCalledTimes(1)
    expect(decodeEnvelope).toHaveBeenCalledTimes(0)

    // 2. Cache read delegates envelope decoding to async decoder
    const cached = await service.readCache("en")
    expect(cached?.version).toBe(1)
    expect(decodeEnvelope).toHaveBeenCalledTimes(1)

    // 3. Desktop background revalidation delegates updated asset decoding to async decoder
    currentAsset = compactV2
    await service.revalidate("en", acquired)
    expect(decodeDownloadedBytes).toHaveBeenCalledTimes(2)
    expect(events).toContainEqual({ type: "updated", lang: "en" })

    // 4. Manual update delegates decoding to async decoder
    currentAsset = compactV3
    const updated = await service.update("en")
    expect(updated.version).toBe(3)
    expect(decodeDownloadedBytes).toHaveBeenCalledTimes(3)
  })

  test("aborting during async readCache does not evict a valid cached envelope", async () => {
    const sample = { ...sampleWordset(1), assetChecksum: fixtureChecksum(sampleWordset(1)) }
    const envelope = createWordsetEnvelope(sample)
    const entries = new Map<string, unknown>([["en", envelope]])
    const remove = mock(async (lang: string) => { entries.delete(lang) })
    const storage: WordsetStorage = {
      read: mock(async lang => entries.get(lang)),
      write: mock(async (lang, data) => { entries.set(lang, data) }),
      remove,
    }
    const decoder: WordsetDecoder = {
      decodeEnvelope: async (_env, signal) => new Promise((_resolve, reject) => {
        signal?.addEventListener("abort", () => reject(signal.reason), { once: true })
      }),
      decodeDownloadedBytes: async (bytes, meta) => decodeDownloadedBytesSync(bytes, meta),
    }
    const service = new WordsetAcquisition({
      storage,
      fetch: async () => new Response(null, { status: 500 }),
      mobile: () => false,
      confirmation: () => {},
      decoder,
    })

    const controller = new AbortController()
    const pending = service.acquire("en", { signal: controller.signal })
    await new Promise(resolve => setTimeout(resolve, 0))
    controller.abort()

    await expect(pending).rejects.toMatchObject({ name: "AbortError" })
    expect(remove).not.toHaveBeenCalled()
    expect(entries.has("en")).toBe(true)
  })

  test("preserves WordsetError kinds from async decoder on download and background revalidation", async () => {
    const sample = { ...sampleWordset(1), assetChecksum: fixtureChecksum(sampleWordset(1)) }
    const v2 = sampleWordset(2)
    const entries = new Map<string, unknown>([["en", createWordsetEnvelope(sample)]])
    const storage: WordsetStorage = {
      read: mock(async lang => entries.get(lang)),
      write: mock(async (lang, data) => { entries.set(lang, data) }),
      remove: mock(async lang => { entries.delete(lang) }),
    }
    const decoder: WordsetDecoder = {
      decodeEnvelope: async () => sample,
      decodeDownloadedBytes: async () => { throw new WordsetError("parse") },
    }
    const events: WordsetEvent[] = []
    const service = new WordsetAcquisition({
      storage,
      fetch: async input =>
        String(input).endsWith("manifest.json")
          ? new Response(JSON.stringify(fixtureManifest(v2)))
          : new Response(JSON.stringify(v2)),
      mobile: () => false,
      confirmation: () => {},
      decoder,
    })
    service.subscribeUpdates(event => events.push(event))

    await service.revalidate("en", sample)
    expect(events).toContainEqual(expect.objectContaining({
      type: "revalidation-failed",
      lang: "en",
      error: expect.objectContaining({ kind: "parse" }),
    }))
    expect(storage.write).not.toHaveBeenCalled()
  })
})

test("the real worker preserves lazy compact fields via a shared prototype across download and cache transfer", async () => {
  const decoder = createWorkerWordsetDecoder({
    createWorker: () => new Worker(new URL("../decode.worker.ts", import.meta.url), { type: "module" }),
  })
  try {
    const sample = sampleWordset()
    const bytes = new TextEncoder().encode(JSON.stringify(encodeCompactWordset(sample)))
    const { data, envelope } = await decoder.decodeDownloadedBytes(bytes, {
      version: sample.version, checksum: fixtureChecksum(sample),
    })
    expect(bytes.byteLength).toBe(0)
    const cached = await decoder.decodeEnvelope(envelope)
    for (const result of [data, cached]) {
      const first = result.hiraganaWords[0]!
      const second = result.hiraganaWords[1]!
      // Lazy getters live on the shared prototype, not as per-word own properties
      expect(Object.getOwnPropertyDescriptor(first, "romaji")).toBeUndefined()
      expect(Object.getOwnPropertyDescriptor(first, "groups")).toBeUndefined()
      expect(Object.getPrototypeOf(first)).toBe(compactWordPrototype)
      expect(Object.getPrototypeOf(second)).toBe(compactWordPrototype)
      expect(Object.getOwnPropertyDescriptor(compactWordPrototype, "romaji")?.get).toBeTypeOf("function")
      expect(Object.getOwnPropertyDescriptor(compactWordPrototype, "groups")?.get).toBeTypeOf("function")
      expect(Object.getOwnPropertyDescriptor(result, "bothForms")?.get).toBeDefined()

      // First read derives and memoizes onto the word instance as own data properties
      expect(first.romaji).toBe("a")
      expect(Object.getOwnPropertyDescriptor(first, "romaji")?.value).toBe("a")
      expect(Object.getOwnPropertyDescriptor(first, "romaji")?.get).toBeUndefined()
      const firstGroups = first.groups
      expect(firstGroups).toEqual(["h1"])
      expect(first.groups).toBe(firstGroups)
      expect(Object.getOwnPropertyDescriptor(first, "groups")?.value).toBe(firstGroups)

      // Accessing remaining words materializes them to match the full WordSets contract
      for (const word of [...result.hiraganaWords, ...result.katakanaWords]) {
        void word.romaji
        void word.groups
      }
      expect(result.hiraganaWords).toEqual(sample.hiraganaWords)
      expect(result.bothForms).toEqual(sample.bothForms)
    }
  } finally {
    decoder.terminate()
  }
}, 15000)

test("regression: worker-side transfer decoding emits plain records without own-property getters and main-thread hydration avoids per-word Object.defineProperty", async () => {
  const payload = {
    format: COMPACT_WORDSET_V2_FORMAT,
    version: 2,
    deriveBothForms: true as const,
    hiraganaWords: [
      ["あ", "a"] as [string, string],
      ["い", "i", null, "custom-i"] as [string, string, null, string],
      ["う", "u", null, null, null, ["custom-g"]] as [string, string, null, null, null, string[]],
    ],
    katakanaWords: [
      ["ア", "a"] as [string, string],
    ],
  }
  const bytes = new TextEncoder().encode(JSON.stringify(payload))
  const checksum = fixtureChecksum(payload)

  const defineSpy = spyOn(Object, "defineProperty")
  try {
    // 1. Direct compact transfer decode installs at most 1 descriptor (bothForms on root), never per-word getters
    defineSpy.mockClear()
    const transferSet = decodeCompactWordsetForTransfer(payload)
    expect(defineSpy).toHaveBeenCalledTimes(1)
    expect(defineSpy.mock.calls[0]?.[1]).toBe("bothForms")

    const [t0, t1, t2] = transferSet.hiraganaWords
    expect(Object.getPrototypeOf(t0!)).toBe(Object.prototype)
    expect(Object.getOwnPropertyDescriptor(t0!, "romaji")).toBeUndefined()
    expect(Object.getOwnPropertyDescriptor(t0!, "groups")).toBeUndefined()
    expect(Object.getOwnPropertyDescriptor(t1!, "romaji")?.value).toBe("custom-i")
    expect(Object.getOwnPropertyDescriptor(t1!, "groups")).toBeUndefined()
    expect(Object.getOwnPropertyDescriptor(t2!, "romaji")).toBeUndefined()
    expect(Object.getOwnPropertyDescriptor(t2!, "groups")?.value).toEqual(["custom-g"])

    // 2. Storage transfer helpers share the same zero-per-word-getter behavior
    defineSpy.mockClear()
    const { data: dlData, envelope } = decodeDownloadedBytesForTransfer(bytes, { version: 2, checksum })
    expect(defineSpy).toHaveBeenCalledTimes(1)
    expect(Object.getOwnPropertyDescriptor(dlData.hiraganaWords[0]!, "romaji")).toBeUndefined()

    defineSpy.mockClear()
    const envData = decodeWordsetEnvelopeForTransfer(envelope)
    expect(defineSpy).toHaveBeenCalledTimes(1)
    expect(Object.getOwnPropertyDescriptor(envData.hiraganaWords[0]!, "romaji")).toBeUndefined()

    // 3. Main-thread hydration attaches shared prototype without calling Object.defineProperty per word
    defineSpy.mockClear()
    const h0 = restoreTransferWord({ ...t0! })
    const h1 = restoreTransferWord({ ...t1! })
    const h2 = restoreTransferWord({ ...t2! })
    const alreadyComplete = restoreTransferWord({ kana: "え", romaji: "e", type: "hiragana", groups: ["h1"] })
    expect(defineSpy).not.toHaveBeenCalled()

    expect(Object.getPrototypeOf(h0)).toBe(compactWordPrototype)
    expect(Object.getPrototypeOf(h1)).toBe(compactWordPrototype)
    expect(Object.getPrototypeOf(h2)).toBe(compactWordPrototype)
    expect(Object.getPrototypeOf(alreadyComplete)).toBe(Object.prototype)

    // Explicit overrides shadow prototype getters; missing fields derive and memoize
    expect(h1.romaji).toBe("custom-i")
    expect(h1.groups).toEqual(["h1"])
    expect(h2.romaji).toBe("u")
    expect(h2.groups).toEqual(["custom-g"])
    expect(h0.romaji).toBe("a")
    expect(h0.groups).toEqual(["h1"])
    expect(Object.getOwnPropertyDescriptor(h0, "romaji")?.value).toBe("a")
    expect(Object.getOwnPropertyDescriptor(h0, "groups")?.value).toEqual(["h1"])
  } finally {
    defineSpy.mockRestore()
  }

  // 4. End-to-end worker-client binary hydration calls Object.defineProperty only for bothForms, never per word
  FakeWorker.instances = []
  const decoder = createWorkerWordsetDecoder({ createWorker: () => new FakeWorker() as unknown as Worker })
  const defineClientSpy = spyOn(Object, "defineProperty")
  try {
    const env = legacyEnvelope(sampleWordset(2))
    const pending = decoder.decodeEnvelope(env)
    await new Promise(resolve => setTimeout(resolve, 0))
    const worker = FakeWorker.instances[0]!
    const id = worker.sent[0]!.message.id
    const binaryBytes = encodeBinaryWordset(decodeCompactWordsetForTransfer(payload))

    defineClientSpy.mockClear()
    worker.emitMessage({
      type: "result",
      id,
      ok: true,
      binaryBuffer: binaryBytes.buffer as ArrayBuffer,
    })

    const assembled = await pending
    expect(defineClientSpy).toHaveBeenCalledTimes(1)
    expect(defineClientSpy.mock.calls[0]?.[1]).toBe("bothForms")
    expect(Object.getPrototypeOf(assembled.hiraganaWords[0]!)).toBe(compactWordPrototype)
    expect(assembled.hiraganaWords[0]!.romaji).toBe("a")
    expect(assembled.hiraganaWords[0]!.groups).toEqual(["h1"])
    expect(assembled.bothForms).toHaveLength(1)
    expect(assembled.bothForms![0]!.kana).toBe("ア")
  } finally {
    defineClientSpy.mockRestore()
    decoder.terminate()
  }
})

test("a review item saved from a never-read worker-hydrated word persists its derived romaji and groups", () => {
  const word = restoreTransferWord({ kana: "みず", type: "hiragana", meaning: "water" })
  expect(Object.hasOwn(word, "romaji")).toBe(false)
  expect(Object.hasOwn(word, "groups")).toBe(false)
  try {
    saveReviewItem("words", { word, options: null }, "missed", 100)
    const [item] = readReviewDeck("words")
    expect(item?.question.word).toMatchObject({ kana: "みず", romaji: "mizu", type: "hiragana", meaning: "water" })
    expect(item?.question.word?.groups.length).toBeGreaterThan(0)
  } finally {
    localStorage.clear()
  }
})

test("restoreTransferWord avoids Object.setPrototypeOf and Object.defineProperty for standard transfer words while preserving partial-override and complete-word contracts", () => {
  const setProtoSpy = spyOn(Object, "setPrototypeOf")
  const defineSpy = spyOn(Object, "defineProperty")
  try {
    // Standard transfer word with optional fields
    const standardFull = restoreTransferWord({
      kana: "みず",
      type: "hiragana",
      meaning: "water",
      kanji: "水",
      length: 2,
    })
    // Standard transfer word without optional fields (and explicit undefined omitted)
    const standardMinimal = restoreTransferWord({
      kana: "あ",
      type: "hiragana",
      meaning: undefined,
    })
    // Already complete transfer word (both romaji and groups present)
    const completeInput = {
      kana: "え",
      romaji: "e",
      type: "hiragana" as const,
      groups: ["h1"],
      meaning: "picture",
    }
    const complete = restoreTransferWord(completeInput)

    expect(setProtoSpy).not.toHaveBeenCalled()
    expect(defineSpy).not.toHaveBeenCalled()

    expect(Object.getPrototypeOf(standardFull)).toBe(compactWordPrototype)
    expect(Object.hasOwn(standardFull, "romaji")).toBe(false)
    expect(Object.hasOwn(standardFull, "groups")).toBe(false)
    expect(standardFull).toMatchObject({ kana: "みず", type: "hiragana", meaning: "water", kanji: "水", length: 2 })

    expect(Object.getPrototypeOf(standardMinimal)).toBe(compactWordPrototype)
    expect(Object.hasOwn(standardMinimal, "meaning")).toBe(false)
    expect(Object.hasOwn(standardMinimal, "kanji")).toBe(false)
    expect(Object.hasOwn(standardMinimal, "length")).toBe(false)

    expect(complete).toBe(completeInput)
    expect(Object.getPrototypeOf(complete)).toBe(Object.prototype)

    // Partial-override transfer words fall back to Object.setPrototypeOf without invoking prototype setters
    const romajiOverride = restoreTransferWord({ kana: "い", type: "hiragana", romaji: "custom-i" })
    const groupsOverride = restoreTransferWord({ kana: "う", type: "hiragana", groups: ["custom-g"] })

    expect(setProtoSpy).toHaveBeenCalledTimes(2)
    expect(defineSpy).not.toHaveBeenCalled()
    expect(Object.getPrototypeOf(romajiOverride)).toBe(compactWordPrototype)
    expect(Object.getPrototypeOf(groupsOverride)).toBe(compactWordPrototype)
    expect(Object.getOwnPropertyDescriptor(romajiOverride, "romaji")?.value).toBe("custom-i")
    expect(Object.hasOwn(romajiOverride, "groups")).toBe(false)
    expect(Object.getOwnPropertyDescriptor(groupsOverride, "groups")?.value).toEqual(["custom-g"])
    expect(Object.hasOwn(groupsOverride, "romaji")).toBe(false)

    // Lazy derivation and memoization still work on first read
    expect(standardFull.romaji).toBe("mizu")
    expect(standardFull.groups).toEqual(["h7", "h12_a"])
    expect(Object.getOwnPropertyDescriptor(standardFull, "romaji")?.value).toBe("mizu")
    expect(Object.getOwnPropertyDescriptor(standardFull, "groups")?.value).toEqual(["h7", "h12_a"])
    expect(romajiOverride.groups).toEqual(["h1"])
    expect(groupsOverride.romaji).toBe("u")
  } finally {
    setProtoSpy.mockRestore()
    defineSpy.mockRestore()
  }
})

test("hasLazyDerivedGroups avoids descriptor allocations on compactWordPrototype and preserves behavior across word kinds", () => {
  const workerWord = restoreTransferWord({ kana: "かき", type: "hiragana", meaning: "persimmon" })
  const workerRomajiOverride = restoreTransferWord({ kana: "かき", type: "hiragana", romaji: "custom" })
  const workerGroupsOverride = restoreTransferWord({ kana: "かき", type: "hiragana", groups: ["custom"] })
  const syncDecoded = decodeCompactWordset({
    format: COMPACT_WORDSET_V2_FORMAT,
    version: 1,
    hiraganaWords: [["かき", "persimmon"]],
    katakanaWords: [],
  })
  const syncWord = syncDecoded.hiraganaWords[0]!
  const plainWord = { kana: "かき", romaji: "kaki", type: "hiragana" as const, groups: ["h2"] }
  const nullProtoWord = Object.assign(Object.create(null), plainWord)
  const customProto = Object.defineProperty({}, "groups", Object.getOwnPropertyDescriptor(compactWordPrototype, "groups")!)
  const customProtoWord = Object.create(customProto)
  customProtoWord.kana = "かき"
  customProtoWord.type = "hiragana"

  // Fast path on compactWordPrototype performs zero Object.getOwnPropertyDescriptor calls
  const getDescSpy = spyOn(Object, "getOwnPropertyDescriptor")
  try {
    expect(hasLazyDerivedGroups(workerWord)).toBe(true)
    expect(hasLazyDerivedGroups(workerRomajiOverride)).toBe(true)
    expect(hasLazyDerivedGroups(workerGroupsOverride)).toBe(false)
    expect(getDescSpy).not.toHaveBeenCalled()

    // Materializing workerWord transitions hasLazyDerivedGroups to false without descriptor allocations
    void workerWord.groups
    expect(hasLazyDerivedGroups(workerWord)).toBe(false)
    expect(getDescSpy).not.toHaveBeenCalled()
  } finally {
    getDescSpy.mockRestore()
  }

  // Sync-decoded (createCompactWord), materialized, plain, null-proto, and custom-proto words
  expect(hasLazyDerivedGroups(syncWord)).toBe(true)
  void syncWord.groups
  expect(hasLazyDerivedGroups(syncWord)).toBe(false)

  expect(hasLazyDerivedGroups(plainWord)).toBe(false)
  expect(hasLazyDerivedGroups(nullProtoWord)).toBe(false)

  expect(hasLazyDerivedGroups(customProtoWord)).toBe(true)
  void customProtoWord.groups
  expect(hasLazyDerivedGroups(customProtoWord)).toBe(false)
})

test("worker termination rejects pending legacy cache reads without deleting data or revoking consent", async () => {
  const decoder = createWorkerWordsetDecoder({ createWorker: () => new FakeWorker() as unknown as Worker })
  const remove = mock(async () => {})
  const confirmation = mock(() => {})
  const service = new WordsetAcquisition({
    storage: { read: async () => legacyEnvelope(sampleWordset()), write: async () => {}, remove },
    fetch, mobile: () => true, confirmation, decoder,
  })
  const pending = service.readCache("en")
  await new Promise(resolve => setTimeout(resolve, 0))
  decoder.terminate()
  await expect(pending).rejects.toMatchObject({ kind: "storage" })
  expect(remove).not.toHaveBeenCalled()
  expect(confirmation).not.toHaveBeenCalled()
})

describe("binary columnar wordset codec and worker transfer", () => {
  test("real worker posts a single transferable binary ArrayBuffer message without chunked structured cloning", async () => {
    const receivedMessages: WorkerResponse[] = []
    const realWorker = new Worker(new URL("../decode.worker.ts", import.meta.url), { type: "module" })
    try {
      await new Promise<void>(resolve => {
        realWorker.onmessage = (event: MessageEvent<WorkerResponse>) => {
          receivedMessages.push(event.data)
          if (event.data.type === "ready") resolve()
        }
      })

      const sample = sampleWordset(3)
      const bytes = new TextEncoder().encode(JSON.stringify(encodeCompactWordset(sample)))
      const checksum = fixtureChecksum(sample)
      const result = await new Promise<WorkerResponse>(resolve => {
        realWorker.onmessage = (event: MessageEvent<WorkerResponse>) => {
          receivedMessages.push(event.data)
          if (event.data.type === "result") resolve(event.data)
        }
        realWorker.postMessage(
          { type: "decode-download", id: 1, expectedVersion: 3, checksum, bytes },
          [bytes.buffer],
        )
      })

      // Only ready + 1 single result message (no chunked start/chunk messages)
      expect(receivedMessages).toHaveLength(2)
      expect(receivedMessages.map(m => m.type)).toEqual(["ready", "result"])
      expect(result.type).toBe("result")
      if (result.type === "result" && result.ok && "envelope" in result && result.envelope) {
        expect(result.envelope.format).toBe(COMPACT_WORDSET_BINARY_FORMAT)
        expect(result.envelope.bytes).toBeInstanceOf(Uint8Array)
        expect(result.envelope.bytes.buffer).toBeInstanceOf(ArrayBuffer)
        expect(result.envelope.bytes.byteOffset).toBe(0)
        expect(result.envelope.bytes.byteLength).toBe(result.envelope.bytes.buffer.byteLength)
        const hydrated = decodeBinaryWordset(result.envelope.bytes, {
          version: result.envelope.version,
          assetChecksum: result.envelope.assetChecksum,
        })
        expect(hasLazyDerivedBothForms(hydrated)).toBe(true)
        expect(hasLazyDerivedGroups(hydrated.hiraganaWords[0]!)).toBe(true)
      } else {
        throw new Error("Expected binary envelope result from worker")
      }
    } finally {
      realWorker.terminate()
    }
  }, 15000)

  test("regression: decode.worker.ts contains no chunked structured-clone streaming path", () => {
    const workerSource = readFileSync(new URL("../decode.worker.ts", import.meta.url), "utf8")
    expect(workerSource).not.toContain("STREAM_CHUNK_SIZE")
    expect(workerSource).not.toContain("postWordListChunks")
    expect(workerSource).not.toContain('type: "chunk"')
  })

  test("round-trips the full 189,392-word English dataset losslessly with all overrides and lazy bothForms", async () => {
    const source: WordSets = await Bun.file("data/wordset-en.json").json()
    const compactPayload = encodeCompactWordset(source)
    const transfer = decodeCompactWordsetForTransfer(compactPayload)
    transfer.assetChecksum = "3e7032df83efd3c3cdfc5178ad64aaa315e57055a0e58364541816e73bb72e8f"

    const binaryBytes = encodeBinaryWordset(transfer)
    expect(binaryBytes.byteOffset).toBe(0)
    expect(binaryBytes.byteLength).toBe(binaryBytes.buffer.byteLength)

    const decoded = decodeBinaryWordset(binaryBytes, {
      version: source.version,
      assetChecksum: transfer.assetChecksum,
    })

    expect(decoded.version).toBe(source.version)
    expect(decoded.assetChecksum).toBe(transfer.assetChecksum)
    expect(hasLazyDerivedBothForms(decoded)).toBe(true)
    expect(decoded.hiraganaWords.length).toBe(source.hiraganaWords.length)
    expect(decoded.katakanaWords.length).toBe(source.katakanaWords.length)
    expect(decoded.hiraganaWords.length + decoded.katakanaWords.length).toBe(189392)

    const checkList = (actual: WordSets["hiraganaWords"], expected: WordSets["hiraganaWords"]) => {
      for (let i = 0; i < expected.length; i += 1) {
        const a = actual[i]!
        const e = expected[i]!
        expect(a.kana).toBe(e.kana)
        expect(a.type).toBe(e.type)
        expect(a.meaning).toBe(e.meaning)
        expect(a.kanji).toBe(e.kanji)
        expect(a.length).toBe(e.length)
        expect(a.romaji).toBe(e.romaji)
        expect(a.groups).toEqual(e.groups)
      }
    }
    checkList(decoded.hiraganaWords, source.hiraganaWords)
    checkList(decoded.katakanaWords, source.katakanaWords)
    expect(decoded.bothForms?.length).toBe(source.bothForms?.length)
    checkList(decoded.bothForms!, source.bothForms!)
  }, 15000)

  test("handles empty wordsets, empty strings, NUL characters, explicit bothForms, unaligned subarrays, and overrides", () => {
    const empty: WordSets = { version: 1, hiraganaWords: [], katakanaWords: [] }
    expect(decodeBinaryWordset(encodeBinaryWordset(empty))).toEqual(empty)

    const edge: WordSets = {
      version: 9,
      assetChecksum: "a".repeat(64),
      hiraganaWords: [
        { kana: "あ\0い", romaji: "ai-custom", type: "hiragana", groups: ["g1", "g2"], meaning: "", kanji: "", length: 2 },
        { kana: "う", romaji: "u", type: "katakana", groups: ["h1"], meaning: "m\0x", kanji: "k\0y" },
      ],
      katakanaWords: [
        { kana: "ア", romaji: "a", type: "katakana", groups: ["k1"] },
      ],
      bothForms: [
        { kana: "ア", romaji: "a", type: "katakana", groups: ["k1"], length: 1 },
      ],
    }
    const encoded = encodeBinaryWordset(edge)
    // Test unaligned subarray (byteOffset = 1)
    const padded = new Uint8Array(encoded.byteLength + 5)
    padded.set(encoded, 1)
    const unaligned = padded.subarray(1, 1 + encoded.byteLength)
    expect(decodeBinaryWordset(unaligned)).toEqual(edge)
  })
})
