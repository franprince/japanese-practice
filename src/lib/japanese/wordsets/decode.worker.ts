/** Dedicated module Web Worker for off-thread wordset UTF-8 decoding, JSON parsing, and validation. */
import type { JapaneseWord } from "@/types/japanese"
import { prepareTransferWord, type TransferWord } from "./compact"
import type { StoredWordsetEnvelope, WordSets } from "./contracts"
import { WordsetError, type FailureKind } from "./errors"
import { decodeDownloadedBytesSync, decodeWordsetEnvelope, STORED_WORDSET_FORMAT } from "./storage"

const STREAM_CHUNK_SIZE = 1500

export type WordListKey = "hiraganaWords" | "katakanaWords" | "bothForms"

export type WorkerDecodeEnvelopeRequest = {
  type: "decode-envelope"
  id: number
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

export type WorkerStreamStartMessage = {
  type: "start"
  id: number
  version: number
  assetChecksum?: string
  hiraganaCount: number
  katakanaCount: number
  bothFormsCount: number | null
  deriveBothForms?: boolean
}

export type WorkerStreamChunkMessage = {
  type: "chunk"
  id: number
  list: WordListKey
  offset: number
  words: TransferWord[]
}

export type WorkerResultMessage =
  | { type: "result"; id: number; ok: true; data: WordSets; envelope?: StoredWordsetEnvelope }
  | { type: "result"; id: number; ok: true; streamed: true; envelope?: StoredWordsetEnvelope }
  | { type: "result"; id: number; ok: false; errorKind: FailureKind; message: string }

export type WorkerResponse =
  | WorkerReadyMessage
  | WorkerStreamStartMessage
  | WorkerStreamChunkMessage
  | WorkerResultMessage

type WorkerScope = {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null
  postMessage: (message: WorkerResponse, transfer?: Transferable[]) => void
}

const workerScope = self as unknown as WorkerScope
const canTransferBuffer = (bytes: Uint8Array): boolean =>
  bytes.buffer instanceof ArrayBuffer &&
  bytes.byteOffset === 0 &&
  bytes.byteLength === bytes.buffer.byteLength

function postWordListChunks(id: number, list: WordListKey, words: JapaneseWord[]): void {
  for (let offset = 0; offset < words.length; offset += STREAM_CHUNK_SIZE) {
    workerScope.postMessage({
      type: "chunk",
      id,
      list,
      offset,
      words: words.slice(offset, offset + STREAM_CHUNK_SIZE).map(prepareTransferWord),
    })
  }
}

function postDecodedWordset(id: number, wordset: WordSets, envelope?: StoredWordsetEnvelope): void {
  const transfer: Transferable[] =
    envelope && canTransferBuffer(envelope.bytes) ? [envelope.bytes.buffer] : []

  const deriveBothForms = Boolean(Object.getOwnPropertyDescriptor(wordset, "bothForms")?.get)
  const bothForms = deriveBothForms ? undefined : wordset.bothForms
  workerScope.postMessage({
    type: "start",
    id,
    version: wordset.version,
    assetChecksum: wordset.assetChecksum,
    hiraganaCount: wordset.hiraganaWords.length,
    katakanaCount: wordset.katakanaWords.length,
    bothFormsCount: bothForms?.length ?? null,
    deriveBothForms,
  })
  postWordListChunks(id, "hiraganaWords", wordset.hiraganaWords)
  postWordListChunks(id, "katakanaWords", wordset.katakanaWords)
  if (bothForms) {
    postWordListChunks(id, "bothForms", bothForms)
  }
  workerScope.postMessage(
    envelope
      ? { type: "result", id, ok: true, streamed: true, envelope }
      : { type: "result", id, ok: true, streamed: true },
    transfer,
  )
}

function handleDecodeEnvelope(request: WorkerDecodeEnvelopeRequest): void {
  const data = decodeWordsetEnvelope({ ...request, format: STORED_WORDSET_FORMAT })
  postDecodedWordset(request.id, data)
}

function handleDecodeDownload(request: WorkerDecodeDownloadRequest): void {
  const { data, envelope } = decodeDownloadedBytesSync(request.bytes, {
    version: request.expectedVersion,
    checksum: request.checksum,
  })
  postDecodedWordset(request.id, data, envelope)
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
