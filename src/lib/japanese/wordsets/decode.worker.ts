/** Dedicated module Web Worker for off-thread wordset UTF-8 decoding, JSON parsing, and validation. */
import type { JapaneseWord } from "@/types/japanese"
import { encodeCompactWordset, isCompactWordset } from "./compact"
import type { StoredWordsetEnvelope, WordSets } from "./contracts"
import { WordsetError, type FailureKind } from "./errors"
import { validateWordset } from "./validation"

const STORED_WORDSET_FORMAT = "compact-v1-bytes" as const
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
}

export type WorkerStreamChunkMessage = {
  type: "chunk"
  id: number
  list: WordListKey
  offset: number
  words: JapaneseWord[]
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
const textDecoder = new TextDecoder()
const textEncoder = new TextEncoder()

const canTransferBuffer = (bytes: Uint8Array): boolean =>
  bytes.buffer instanceof ArrayBuffer &&
  bytes.byteOffset === 0 &&
  bytes.byteLength === bytes.buffer.byteLength

const totalWordCount = (wordset: WordSets): number =>
  wordset.hiraganaWords.length +
  wordset.katakanaWords.length +
  (wordset.bothForms?.length ?? 0)

function postWordListChunks(id: number, list: WordListKey, words: JapaneseWord[]): void {
  for (let offset = 0; offset < words.length; offset += STREAM_CHUNK_SIZE) {
    workerScope.postMessage({
      type: "chunk",
      id,
      list,
      offset,
      words: words.slice(offset, offset + STREAM_CHUNK_SIZE),
    })
  }
}

function postDecodedWordset(id: number, wordset: WordSets, envelope?: StoredWordsetEnvelope): void {
  const transfer: Transferable[] =
    envelope && canTransferBuffer(envelope.bytes) ? [envelope.bytes.buffer] : []

  if (totalWordCount(wordset) <= STREAM_CHUNK_SIZE) {
    workerScope.postMessage(
      envelope
        ? { type: "result", id, ok: true, data: wordset, envelope }
        : { type: "result", id, ok: true, data: wordset },
      transfer,
    )
    return
  }

  workerScope.postMessage({
    type: "start",
    id,
    version: wordset.version,
    assetChecksum: wordset.assetChecksum,
    hiraganaCount: wordset.hiraganaWords.length,
    katakanaCount: wordset.katakanaWords.length,
    bothFormsCount: wordset.bothForms ? wordset.bothForms.length : null,
  })
  postWordListChunks(id, "hiraganaWords", wordset.hiraganaWords)
  postWordListChunks(id, "katakanaWords", wordset.katakanaWords)
  if (wordset.bothForms) {
    postWordListChunks(id, "bothForms", wordset.bothForms)
  }
  workerScope.postMessage(
    envelope
      ? { type: "result", id, ok: true, streamed: true, envelope }
      : { type: "result", id, ok: true, streamed: true },
    transfer,
  )
}

function handleDecodeEnvelope(request: WorkerDecodeEnvelopeRequest): void {
  let parsed: unknown
  try {
    parsed = JSON.parse(textDecoder.decode(request.bytes))
  } catch {
    workerScope.postMessage({
      type: "result",
      id: request.id,
      ok: false,
      errorKind: "validation",
      message: "Wordset validation failure",
    })
    return
  }

  const decoded = validateWordset(parsed)
  if (decoded.version !== request.version) {
    throw new WordsetError("validation")
  }
  if (request.assetChecksum !== undefined) {
    if (decoded.assetChecksum !== undefined && decoded.assetChecksum !== request.assetChecksum) {
      throw new WordsetError("validation")
    }
    postDecodedWordset(request.id, { ...decoded, assetChecksum: request.assetChecksum })
    return
  }
  postDecodedWordset(request.id, decoded)
}

function handleDecodeDownload(request: WorkerDecodeDownloadRequest): void {
  let parsed: unknown
  try {
    parsed = JSON.parse(textDecoder.decode(request.bytes))
  } catch {
    workerScope.postMessage({
      type: "result",
      id: request.id,
      ok: false,
      errorKind: "parse",
      message: "Wordset parse failure",
    })
    return
  }

  const data = validateWordset(parsed)
  if (data.version !== request.expectedVersion) {
    throw new WordsetError("validation")
  }
  const wordset: WordSets = { ...data, assetChecksum: request.checksum }
  const envelopeBytes = isCompactWordset(parsed)
    ? request.bytes
    : textEncoder.encode(JSON.stringify(encodeCompactWordset(wordset)))
  const envelope: StoredWordsetEnvelope = {
    format: STORED_WORDSET_FORMAT,
    version: wordset.version,
    assetChecksum: request.checksum,
    bytes: envelopeBytes,
  }
  postDecodedWordset(request.id, wordset, envelope)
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
    const errorKind: FailureKind =
      error instanceof WordsetError
        ? error.kind
        : request.type === "decode-envelope"
          ? "validation"
          : "parse"
    const message = error instanceof Error ? error.message : String(error)
    workerScope.postMessage({ type: "result", id: request.id, ok: false, errorKind, message })
  }
}

workerScope.postMessage({ type: "ready" })
