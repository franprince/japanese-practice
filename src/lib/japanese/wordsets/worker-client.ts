/** Worker client for off-thread wordset decoding with transferable buffers and synchronous fallback. */
import { isCompactWordset } from "./compact"
import type { StoredWordsetEnvelope, WordSets } from "./contracts"
import type { WorkerRequest, WorkerResponse } from "./decode.worker"
import { WordsetError } from "./errors"
import { createWordsetEnvelope, decodeWordsetEnvelope, hasValidEnvelopeShape } from "./storage"
import { validateWordset } from "./validation"

export type DecodedDownloadedWordset = {
  data: WordSets
  envelope: StoredWordsetEnvelope
}

export interface WordsetDecoder {
  decodeEnvelope(envelope: StoredWordsetEnvelope, signal?: AbortSignal): Promise<WordSets>
  decodeDownloadedBytes(
    bytes: Uint8Array,
    metadata: { version: number; checksum: string },
    signal?: AbortSignal,
  ): Promise<DecodedDownloadedWordset>
}

export function decodeDownloadedBytesSync(
  bytes: Uint8Array,
  metadata: { version: number; checksum: string },
): DecodedDownloadedWordset {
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
  const wordset: WordSets = { ...data, assetChecksum: metadata.checksum }
  const envelope = isCompactWordset(parsed)
    ? createWordsetEnvelope(wordset, bytes)
    : createWordsetEnvelope(wordset)
  return { data: wordset, envelope }
}

const canTransferBuffer = (bytes: Uint8Array): boolean =>
  bytes.buffer instanceof ArrayBuffer &&
  bytes.byteOffset === 0 &&
  bytes.byteLength === bytes.buffer.byteLength

const canUseDefaultBrowserWorker = (): boolean =>
  typeof Worker === "function" &&
  typeof window !== "undefined" &&
  !("happyDOM" in window)

type PendingRequest = {
  resolve: (value: WordSets | DecodedDownloadedWordset) => void
  reject: (reason: unknown) => void
  cleanup: () => void
  fallbackKind: "validation" | "parse"
  streamed?: WordSets
}

export interface WorkerWordsetDecoderOptions {
  /** Custom worker factory (primarily for tests). When omitted, uses the default browser module worker. */
  createWorker?: () => Worker
}

export function createWorkerWordsetDecoder(options: WorkerWordsetDecoderOptions = {}): WordsetDecoder & {
  terminate: () => void
} {
  let worker: Worker | undefined
  let ready = false
  let readyPromise: Promise<boolean> | undefined
  let resolveReady: ((ok: boolean) => void) | undefined
  let disabled = false
  let nextId = 1
  const pending = new Map<number, PendingRequest>()

  const terminateWorker = (crashError?: Error) => {
    const current = worker
    worker = undefined
    ready = false
    readyPromise = undefined
    const pendingReady = resolveReady
    resolveReady = undefined
    pendingReady?.(false)
    try {
      current?.terminate()
    } catch {
      /* worker already terminated */
    }
    if (crashError) {
      const entries = [...pending.values()]
      pending.clear()
      for (const entry of entries) {
        entry.cleanup()
        entry.reject(new WordsetError(entry.fallbackKind, crashError))
      }
    }
  }

  const ensureWorkerReady = (signal?: AbortSignal): Promise<boolean> => {
    if (disabled) return Promise.resolve(false)
    if (!options.createWorker && !canUseDefaultBrowserWorker()) {
      return Promise.resolve(false)
    }
    if (worker && ready) return Promise.resolve(true)
    if (!worker) {
      try {
        worker = options.createWorker
          ? options.createWorker()
          : new Worker(new URL("./decode.worker.ts", import.meta.url), { type: "module" })
      } catch {
        disabled = true
        return Promise.resolve(false)
      }

      readyPromise = new Promise<boolean>(resolve => {
        resolveReady = resolve
      })

      worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
        const message = event.data
        if (message.type === "ready") {
          ready = true
          const done = resolveReady
          resolveReady = undefined
          done?.(true)
          return
        }
        const entry = pending.get(message.id)
        if (!entry) return
        if (message.type === "start") {
          const assembled: WordSets = {
            version: message.version,
            hiraganaWords: new Array(message.hiraganaCount),
            katakanaWords: new Array(message.katakanaCount),
          }
          if (message.assetChecksum !== undefined) {
            assembled.assetChecksum = message.assetChecksum
          }
          if (message.bothFormsCount !== null) {
            assembled.bothForms = new Array(message.bothFormsCount)
          }
          entry.streamed = assembled
          return
        }
        if (message.type === "chunk") {
          const target = entry.streamed?.[message.list]
          if (!target) return
          const { words, offset } = message
          for (let i = 0; i < words.length; i += 1) {
            target[offset + i] = words[i]!
          }
          return
        }
        pending.delete(message.id)
        entry.cleanup()
        if (!message.ok) {
          entry.reject(new WordsetError(message.errorKind, new Error(message.message)))
          return
        }
        const data = "streamed" in message ? entry.streamed : message.data
        if (!data) {
          entry.reject(new WordsetError(entry.fallbackKind, new Error("Wordset decode worker returned empty result")))
          return
        }
        if (message.envelope) {
          entry.resolve({ data, envelope: message.envelope })
        } else {
          entry.resolve(data)
        }
      }

      worker.onerror = (event: ErrorEvent) => {
        event.preventDefault?.()
        if (!ready) {
          disabled = true
          terminateWorker()
          return
        }
        terminateWorker(new Error(event.message || "Wordset decode worker failed"))
      }

      worker.onmessageerror = () => {
        if (!ready) {
          disabled = true
          terminateWorker()
          return
        }
        terminateWorker(new Error("Wordset decode worker returned an unreadable response"))
      }
    }

    const waitReady = readyPromise ?? Promise.resolve(false)
    if (!signal) return waitReady
    if (signal.aborted) return Promise.reject(signal.reason)
    return new Promise<boolean>((resolve, reject) => {
      const onAbort = () => reject(signal.reason)
      signal.addEventListener("abort", onAbort, { once: true })
      waitReady.then(
        value => {
          signal.removeEventListener("abort", onAbort)
          resolve(value)
        },
        error => {
          signal.removeEventListener("abort", onAbort)
          reject(error)
        },
      )
    })
  }

  const sendRequest = <T extends WordSets | DecodedDownloadedWordset>(
    request: WorkerRequest,
    transfer: Transferable[],
    fallbackKind: "validation" | "parse",
    signal?: AbortSignal,
  ): Promise<T> => {
    signal?.throwIfAborted()
    const instance = worker
    if (!instance) {
      return Promise.reject(new WordsetError(fallbackKind, new Error("Wordset decode worker unavailable")))
    }
    return new Promise<T>((resolve, reject) => {
      const onAbort = () => {
        if (!pending.delete(request.id)) return
        reject(signal!.reason)
      }
      const cleanup = () => {
        signal?.removeEventListener("abort", onAbort)
      }
      signal?.addEventListener("abort", onAbort, { once: true })
      pending.set(request.id, {
        resolve: value => resolve(value as T),
        reject,
        cleanup,
        fallbackKind,
      })
      try {
        instance.postMessage(request, transfer)
      } catch (error) {
        if (pending.delete(request.id)) {
          cleanup()
        }
        terminateWorker(error instanceof Error ? error : new Error(String(error)))
        reject(new WordsetError(fallbackKind, error))
      }
    })
  }

  return {
    async decodeEnvelope(envelope: StoredWordsetEnvelope, signal?: AbortSignal): Promise<WordSets> {
      signal?.throwIfAborted()
      if (!hasValidEnvelopeShape(envelope)) {
        throw new WordsetError("validation")
      }
      const useWorker = await ensureWorkerReady(signal)
      signal?.throwIfAborted()
      if (!useWorker) {
        return decodeWordsetEnvelope(envelope)
      }
      const id = nextId++
      const transfer: Transferable[] = canTransferBuffer(envelope.bytes) ? [envelope.bytes.buffer] : []
      return sendRequest<WordSets>(
        {
          type: "decode-envelope",
          id,
          version: envelope.version,
          assetChecksum: envelope.assetChecksum,
          bytes: envelope.bytes,
        },
        transfer,
        "validation",
        signal,
      )
    },

    async decodeDownloadedBytes(
      bytes: Uint8Array,
      metadata: { version: number; checksum: string },
      signal?: AbortSignal,
    ): Promise<DecodedDownloadedWordset> {
      signal?.throwIfAborted()
      const useWorker = await ensureWorkerReady(signal)
      signal?.throwIfAborted()
      if (!useWorker) {
        return decodeDownloadedBytesSync(bytes, metadata)
      }
      const id = nextId++
      const transfer: Transferable[] = canTransferBuffer(bytes) ? [bytes.buffer] : []
      return sendRequest<DecodedDownloadedWordset>(
        {
          type: "decode-download",
          id,
          expectedVersion: metadata.version,
          checksum: metadata.checksum,
          bytes,
        },
        transfer,
        "parse",
        signal,
      )
    },

    terminate() {
      terminateWorker()
    },
  }
}

export const defaultWordsetDecoder: WordsetDecoder = createWorkerWordsetDecoder()
