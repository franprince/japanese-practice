/** Worker client for off-thread wordset decoding with transferable binary buffers and synchronous fallback. */
import { decodeBinaryWordset } from "./compact"
import type { StoredWordsetEnvelope, WordSets } from "./contracts"
import type { WorkerRequest, WorkerResponse } from "./decode.worker"
import { WordsetError } from "./errors"
import {
  decodeDownloadedBytesSync,
  decodeWordsetEnvelope,
  hasValidEnvelopeShape,
  STORED_WORDSET_FORMAT,
} from "./storage"


type DecodedDownloadedWordset = {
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

export { decodeDownloadedBytesSync } from "./storage"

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

  let startupTimer: ReturnType<typeof setTimeout> | undefined
  const terminateWorker = (crashError = new Error("Wordset worker terminated")) => {
    clearTimeout(startupTimer)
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
    for (const entry of pending.values()) {
      entry.cleanup()
      entry.reject(new WordsetError("storage", crashError))
    }
    pending.clear()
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

      const current = worker
      startupTimer = setTimeout(() => {
        if (current !== worker || ready) return
        disabled = true
        terminateWorker()
      }, 10000)
      worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
        if (current !== worker) return
        const message = event.data
        if (message.type === "ready") {
          clearTimeout(startupTimer)
          ready = true
          const done = resolveReady
          resolveReady = undefined
          done?.(true)
          return
        }
        const entry = pending.get(message.id)
        if (!entry) return
        pending.delete(message.id)
        entry.cleanup()
        if (!message.ok) {
          entry.reject(new WordsetError(message.errorKind, new Error(message.message)))
          return
        }
        try {
          if ("binaryBuffer" in message) {
            const data = decodeBinaryWordset(new Uint8Array(message.binaryBuffer))
            if (message.envelope) {
              entry.resolve({ data, envelope: message.envelope })
            } else {
              entry.resolve(data)
            }
            return
          }
          if ("data" in message) {
            if (!message.data) {
              entry.reject(new WordsetError("storage", new Error("Wordset decode worker returned empty result")))
              return
            }
            if (message.envelope) {
              entry.resolve({ data: message.data, envelope: message.envelope })
            } else {
              entry.resolve(message.data)
            }
            return
          }
          if (message.envelope) {
            const data = decodeBinaryWordset(message.envelope.bytes, {
              version: message.envelope.version,
              assetChecksum: message.envelope.assetChecksum,
            })
            entry.resolve({ data, envelope: message.envelope })
            return
          }
          entry.reject(new WordsetError("storage", new Error("Wordset decode worker returned empty result")))
        } catch (error) {
          entry.reject(error instanceof WordsetError ? error : new WordsetError("validation", error))
        }
      }

      worker.onerror = (event: ErrorEvent) => {
        event.preventDefault?.()
        if (current !== worker) return
        if (!ready) {
          disabled = true
          terminateWorker()
          return
        }
        terminateWorker(new Error(event.message || "Wordset decode worker failed"))
      }

      worker.onmessageerror = () => {
        if (current !== worker) return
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
    signal?: AbortSignal,
  ): Promise<T> => {
    signal?.throwIfAborted()
    const instance = worker
    if (!instance) {
      return Promise.reject(new WordsetError("storage", new Error("Wordset decode worker unavailable")))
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
      })
      try {
        instance.postMessage(request, transfer)
      } catch (error) {
        if (pending.delete(request.id)) {
          cleanup()
        }
        terminateWorker(error instanceof Error ? error : new Error(String(error)))
        reject(new WordsetError("storage", error))
      }
    })
  }

  return {
    async decodeEnvelope(envelope: StoredWordsetEnvelope, signal?: AbortSignal): Promise<WordSets> {
      signal?.throwIfAborted()
      if (!hasValidEnvelopeShape(envelope)) {
        throw new WordsetError("validation")
      }
      // Fast warm-cache path: pre-validated binary columnar envelopes hydrate directly without worker IPC or JSON parsing.
      if (envelope.format === STORED_WORDSET_FORMAT) {
        return decodeWordsetEnvelope(envelope)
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
          format: envelope.format,
          version: envelope.version,
          assetChecksum: envelope.assetChecksum,
          bytes: envelope.bytes,
        },
        transfer,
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
        signal,
      )
    },

    terminate() {
      terminateWorker()
    },
  }
}

export const defaultWordsetDecoder: WordsetDecoder = createWorkerWordsetDecoder()
