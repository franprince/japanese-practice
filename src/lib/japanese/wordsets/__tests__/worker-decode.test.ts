import { describe, expect, mock, test } from "bun:test"
import { WordsetAcquisition } from "../acquisition"
import { encodeCompactWordset } from "../compact"
import type { StoredWordsetEnvelope, WordsetEvent, WordsetFetch, WordsetStorage, WordSets } from "../contracts"
import type { WorkerRequest, WorkerResponse } from "../decode.worker"
import { WordsetError } from "../errors"
import { createWordsetEnvelope } from "../storage"
import { createWorkerWordsetDecoder, decodeDownloadedBytesSync, type WordsetDecoder } from "../worker-client"
import { fixtureChecksum, fixtureManifest } from "@/test/wordset-fixture"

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
  test("performs ready handshake, transfers full ArrayBuffer, and decodes envelope and download responses", async () => {
    FakeWorker.instances = []
    const decoder = createWorkerWordsetDecoder({ createWorker: () => new FakeWorker() as unknown as Worker })
    const sample = { ...sampleWordset(2), assetChecksum: fixtureChecksum(sampleWordset(2)) }
    const envelope = createWordsetEnvelope(sample)

    const envelopePromise = decoder.decodeEnvelope(envelope)
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(FakeWorker.instances).toHaveLength(1)
    const worker = FakeWorker.instances[0]!
    expect(worker.sent).toHaveLength(1)
    expect(worker.sent[0]?.message).toMatchObject({
      type: "decode-envelope",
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

  test("assembles streamed chunks into complete WordSets", async () => {
    FakeWorker.instances = []
    const decoder = createWorkerWordsetDecoder({ createWorker: () => new FakeWorker() as unknown as Worker })
    const sample = { ...sampleWordset(4), assetChecksum: fixtureChecksum(sampleWordset(4)) }
    const envelope = createWordsetEnvelope(sample)

    const pending = decoder.decodeEnvelope(envelope)
    await new Promise(resolve => setTimeout(resolve, 0))
    const worker = FakeWorker.instances[0]!
    const id = worker.sent[0]!.message.id

    worker.emitMessage({
      type: "start",
      id,
      version: 4,
      assetChecksum: sample.assetChecksum,
      hiraganaCount: 2,
      katakanaCount: 1,
      bothFormsCount: 1,
    })
    worker.emitMessage({ type: "chunk", id, list: "hiraganaWords", offset: 0, words: [sample.hiraganaWords[0]!] })
    worker.emitMessage({ type: "chunk", id, list: "hiraganaWords", offset: 1, words: [sample.hiraganaWords[1]!] })
    worker.emitMessage({ type: "chunk", id, list: "katakanaWords", offset: 0, words: sample.katakanaWords })
    worker.emitMessage({ type: "chunk", id, list: "bothForms", offset: 0, words: sample.bothForms! })
    worker.emitMessage({ type: "result", id, ok: true, streamed: true })

    expect(await pending).toEqual(sample)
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
    const envelope = createWordsetEnvelope(sample)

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
    const envelope = createWordsetEnvelope(sample)
    expect(await decoder.decodeEnvelope(envelope)).toEqual(sample)
  })

  test("recovers from mid-flight worker crashes by terminating and spawning a fresh worker on retry", async () => {
    FakeWorker.instances = []
    const decoder = createWorkerWordsetDecoder({ createWorker: () => new FakeWorker() as unknown as Worker })
    const sample = sampleWordset(1)
    const envelope = createWordsetEnvelope(sample)

    const first = decoder.decodeEnvelope(envelope)
    await new Promise(resolve => setTimeout(resolve, 0))
    const w1 = FakeWorker.instances[0]!
    w1.emitError("OOM crash")
    await expect(first).rejects.toMatchObject({ kind: "storage" })
    expect(w1.terminated).toBe(true)

    const second = decoder.decodeEnvelope(createWordsetEnvelope(sample))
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

    const abortedPromise = decoder.decodeEnvelope(createWordsetEnvelope(sample1), controller.signal)
    const keptPromise = decoder.decodeEnvelope(createWordsetEnvelope(sample2))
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

test("the real worker preserves lazy compact fields across download and cache transfer", async () => {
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
      expect(Object.getOwnPropertyDescriptor(result.hiraganaWords[0]!, "romaji")?.get).toBeDefined()
      expect(Object.getOwnPropertyDescriptor(result.hiraganaWords[0]!, "groups")?.get).toBeDefined()
      expect(Object.getOwnPropertyDescriptor(result, "bothForms")?.get).toBeDefined()
      expect(result.hiraganaWords).toEqual(sample.hiraganaWords)
      expect(result.bothForms).toEqual(sample.bothForms)
    }
  } finally {
    decoder.terminate()
  }
}, 15000)

test("worker termination rejects pending cache reads without deleting data or revoking consent", async () => {
  const decoder = createWorkerWordsetDecoder({ createWorker: () => new FakeWorker() as unknown as Worker })
  const remove = mock(async () => {})
  const confirmation = mock(() => {})
  const service = new WordsetAcquisition({
    storage: { read: async () => createWordsetEnvelope(sampleWordset()), write: async () => {}, remove },
    fetch, mobile: () => true, confirmation, decoder,
  })
  const pending = service.readCache("en")
  await new Promise(resolve => setTimeout(resolve, 0))
  decoder.terminate()
  await expect(pending).rejects.toMatchObject({ kind: "storage" })
  expect(remove).not.toHaveBeenCalled()
  expect(confirmation).not.toHaveBeenCalled()
})
