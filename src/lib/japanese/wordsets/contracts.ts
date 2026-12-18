/** Dataset types shared by transport, storage and lifecycle consumers. */
import type { WordSets } from "@/types/api"
import type { WordsetError } from "./errors"

export type { WordSets } from "@/types/api"
export type DatasetLanguage = "en" | "es"
export type WordsetFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
export type AcquisitionState = { lang: DatasetLanguage } & (
  | { status: "idle" | "checking-cache" | "awaiting-consent" | "persisting" }
  | { status: "downloading"; received: number; total: number | null }
  | { status: "ready"; persistence: "durable" | "memory"; warning?: WordsetError }
  | { status: "failed"; error: WordsetError }
)
export type WordsetEvent = { lang: DatasetLanguage } & (
  | { type: "update-available" | "updated" | "tier-upgraded" }
  | { type: "revalidation-failed" | "diagnostic"; error: WordsetError }
)
export type StoredWordsetFormat = "compact-bin-v1" | "compact-v1-bytes"
export interface StoredWordsetEnvelope {
  format: StoredWordsetFormat
  version: number
  assetChecksum?: string
  bytes: Uint8Array
}
type StoredWordsetRecord = WordSets | StoredWordsetEnvelope
export interface WordsetStorage {
  read(lang: DatasetLanguage): Promise<unknown>
  write(lang: DatasetLanguage, data: StoredWordsetRecord, signal?: AbortSignal): Promise<void>
  remove(lang: DatasetLanguage): Promise<void>
}

export type WordsetTier = "full" | "mobile"
export type WordsetAssetMetadata = {
  version: number
  bytes: number
  checksum: string
  url: string
}
export type WordsetMetadata = WordsetAssetMetadata & {
  language: DatasetLanguage
  mobile?: WordsetAssetMetadata
}
export type WordsetManifest = {
  schemaVersion: 1
  datasets: Record<DatasetLanguage, WordsetMetadata>
}
