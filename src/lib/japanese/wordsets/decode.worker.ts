/** Dedicated module Web Worker for off-thread wordset UTF-8 decoding, JSON parsing, validation, and binary packing. */
import type { StoredWordsetEnvelope, StoredWordsetFormat, WordSets } from "./contracts"
import { WordsetError, type FailureKind } from "./errors"
import {
  decodeDownloadedBytesToBinary,
  decodeWordsetEnvelopeToBinary,
  LEGACY_STORED_WORDSET_FORMAT,
} from "./storage"

export type WorkerDecodeEnvelopeRequest = {
  type: "decode-envelope"
  id: number
  format?: StoredWordsetFormat
  version: number
  assetChecksum?: string
  bytes: Uint8Array
}

export type WorkerDecodeDownloadRequest = {
  type: "decode-download"
  id: number
  expectedVersion: number
  checksum: string
  bytes: Uint8Array
}

export type WorkerRequest = WorkerDecodeEnvelopeRequest | WorkerDecodeDownloadRequest

export type WorkerReadyMessage = {
  type: "ready"
}

export type WorkerResultMessage =
  | { type: "result"; id: number; ok: true; data: WordSets; envelope?: StoredWordsetEnvelope }
  | { type: "result"; id: number; ok: true; binaryBuffer: ArrayBuffer; envelope?: StoredWordsetEnvelope }
  | { type: "result"; id: number; ok: true; envelope: StoredWordsetEnvelope }
  | { type: "result"; id: number; ok: false; errorKind: FailureKind; message: string }

export type WorkerResponse = WorkerReadyMessage | WorkerResultMessage

type WorkerScope = {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null
  postMessage: (message: WorkerResponse, transfer?: Transferable[]) => void
}

const workerScope = self as unknown as WorkerScope
const canTransferBuffer = (bytes: Uint8Array): boolean =>
  bytes.buffer instanceof ArrayBuffer &&
  bytes.byteOffset === 0 &&
  bytes.byteLength === bytes.buffer.byteLength

function handleDecodeEnvelope(request: WorkerDecodeEnvelopeRequest): void {
  const binaryBytes = decodeWordsetEnvelopeToBinary({
    format: request.format ?? LEGACY_STORED_WORDSET_FORMAT,
    version: request.version,
    assetChecksum: request.assetChecksum,
    bytes: request.bytes,
  })
  const transferable = canTransferBuffer(binaryBytes) ? binaryBytes : binaryBytes.slice()
  const binaryBuffer = transferable.buffer as ArrayBuffer
  workerScope.postMessage({ type: "result", id: request.id, ok: true, binaryBuffer }, [binaryBuffer])
}

function handleDecodeDownload(request: WorkerDecodeDownloadRequest): void {
  const envelope = decodeDownloadedBytesToBinary(request.bytes, {
    version: request.expectedVersion,
    checksum: request.checksum,
  })
  const transfer: Transferable[] = canTransferBuffer(envelope.bytes) ? [envelope.bytes.buffer] : []
  workerScope.postMessage({ type: "result", id: request.id, ok: true, envelope }, transfer)
}

workerScope.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const request = event.data
  try {
    if (request.type === "decode-envelope") {
      handleDecodeEnvelope(request)
    } else {
      handleDecodeDownload(request)
    }
  } catch (error) {
    const errorKind: FailureKind = error instanceof WordsetError ? error.kind : "storage"
    const message = error instanceof Error ? error.message : String(error)
    workerScope.postMessage({ type: "result", id: request.id, ok: false, errorKind, message })
  }
}

workerScope.postMessage({ type: "ready" })
