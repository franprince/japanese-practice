export const DEFAULT_JMDICT_URL: string
export const DEFAULT_JMDICT_SHA256: string
export const MAX_COMPRESSED_BYTES: number
export const MAX_DECOMPRESSED_BYTES: number
export const DOWNLOAD_TIMEOUT_MS: number

export function validateJMdictUrl(rawUrl: string): URL
export function normalizeExpectedSha256(expectedSha256: string): string
export function verifySha256(buffer: Uint8Array, expectedSha256: string): string
export function readBoundedResponseBody(res: Response, maxBytes?: number): Promise<Buffer>
export function downloadJMdict(options: {
  url?: string
  expectedSha256?: string
  destPath: string
  fetchImpl?: (input: string, init?: RequestInit) => Promise<Response>
  timeoutMs?: number
  maxCompressedBytes?: number
}): Promise<{ bytes: number; sha256: string }>
export function decompressJMdict(path: string, maxOutputLength?: number): string
export function normalizeGlossTrimmed(g: string): string
export function buildPreNormalizedGlosses(
  rawWords: [string[], string[], [string[], string[], string[]][], number, string, string[]?][],
): string[][][]
