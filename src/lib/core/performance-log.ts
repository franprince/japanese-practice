export type PerformanceMetricType = "long-task" | "inp" | "interaction"

export interface PerformanceLogPayload {
  type: PerformanceMetricType
  duration?: number
  value?: number
  name?: string
  eventType?: string
  eventTarget?: string
  url?: string
}

export interface SanitizedPerformanceLog {
  type: PerformanceMetricType
  duration?: number
  value?: number
  name?: string
  eventType?: string
  eventTarget?: string
  url: string
  userAgent: string | null
  timestamp: number
}

export interface PerformanceValidationOptions {
  referer?: string | null
  userAgent?: string | null
  now?: number
}

export interface PerformanceValidationSuccess {
  ok: true
  entry: SanitizedPerformanceLog
}

export interface PerformanceValidationFailure {
  ok: false
  error: string
}

export type PerformanceValidationResult =
  | PerformanceValidationSuccess
  | PerformanceValidationFailure

export interface BodyReadSuccess {
  ok: true
  text: string
}

export interface BodyReadFailure {
  ok: false
  status: 413
  error: string
}

export type BodyReadResult = BodyReadSuccess | BodyReadFailure

export interface RateLimitCheckResult {
  allowed: boolean
  retryAfterSeconds: number
}

interface RateLimitBucket {
  count: number
  resetAt: number
}

export interface RateLimiterOptions {
  maxRequests?: number
  windowMs?: number
  maxClients?: number
}

export const MAX_PERFORMANCE_LOG_BYTES = 4096
export const MAX_PERFORMANCE_METRIC_MS = 600_000
export const MAX_PERFORMANCE_TEXT_LENGTH = 200
export const MAX_PERFORMANCE_URL_LENGTH = 256
export const MAX_PERFORMANCE_USER_AGENT_LENGTH = 512
export const DEFAULT_RATE_LIMIT_MAX_REQUESTS = 30
export const DEFAULT_RATE_LIMIT_WINDOW_MS = 60_000
export const DEFAULT_RATE_LIMIT_MAX_CLIENTS = 1_000

const VALID_TYPES = new Set<string>(["long-task", "inp", "interaction"])
const ALLOWED_PAYLOAD_KEYS = new Set<string>([
  "type",
  "duration",
  "value",
  "name",
  "eventType",
  "eventTarget",
  "url",
])
const RELATIVE_PATHNAME_PATTERN = /^\/(?!\/)[^\u0000-\u001f\u007f\s?#\\]*$/
const CONTROL_CHAR_PATTERN = /[\u0000-\u001f\u007f]/
const CLIENT_KEY_PATTERN = /^[A-Za-z0-9.:_%-]+$/

export function isValidRelativePathname(value: string): boolean {
  return (
    value.length >= 1 &&
    value.length <= MAX_PERFORMANCE_URL_LENGTH &&
    RELATIVE_PATHNAME_PATTERN.test(value)
  )
}

export function resolveRefererPathname(referer: string | null | undefined): string | null {
  if (!referer) return null
  try {
    const parsed = new URL(referer)
    return isValidRelativePathname(parsed.pathname) ? parsed.pathname : null
  } catch {
    return null
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false
  }
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function validateBoundedMetricNumber(value: unknown): number | null {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > MAX_PERFORMANCE_METRIC_MS
  ) {
    return null
  }
  return value
}

function validateBoundedString(value: unknown): string | null {
  if (
    typeof value !== "string" ||
    value.length > MAX_PERFORMANCE_TEXT_LENGTH ||
    CONTROL_CHAR_PATTERN.test(value)
  ) {
    return null
  }
  return value
}

function sanitizeUserAgent(userAgent: string | null | undefined): string | null {
  if (!userAgent) return null
  return userAgent
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .slice(0, MAX_PERFORMANCE_USER_AGENT_LENGTH)
}

export function validatePerformanceLogPayload(
  raw: unknown,
  options: PerformanceValidationOptions = {},
): PerformanceValidationResult {
  if (!isPlainRecord(raw)) {
    return { ok: false, error: "Payload must be a JSON object" }
  }

  for (const key of Object.keys(raw)) {
    if (!ALLOWED_PAYLOAD_KEYS.has(key)) {
      return { ok: false, error: `Unsupported field: ${key}` }
    }
  }

  const metricType = raw.type
  if (typeof metricType !== "string" || !VALID_TYPES.has(metricType)) {
    return { ok: false, error: "Invalid performance metric type" }
  }

  let resolvedUrl: string
  if (raw.url !== undefined) {
    if (typeof raw.url !== "string" || !isValidRelativePathname(raw.url)) {
      return { ok: false, error: "Invalid url pathname" }
    }
    resolvedUrl = raw.url
  } else {
    resolvedUrl = resolveRefererPathname(options.referer) ?? "/"
  }

  const entry: SanitizedPerformanceLog = {
    type: metricType as PerformanceMetricType,
    url: resolvedUrl,
    userAgent: sanitizeUserAgent(options.userAgent),
    timestamp: options.now ?? Date.now(),
  }

  if (raw.duration !== undefined) {
    const duration = validateBoundedMetricNumber(raw.duration)
    if (duration === null) {
      return { ok: false, error: "Invalid metric duration" }
    }
    entry.duration = duration
  }

  if (raw.value !== undefined) {
    const value = validateBoundedMetricNumber(raw.value)
    if (value === null) {
      return { ok: false, error: "Invalid metric value" }
    }
    entry.value = value
  }

  if (raw.name !== undefined) {
    const name = validateBoundedString(raw.name)
    if (name === null) {
      return { ok: false, error: "Invalid metric name" }
    }
    entry.name = name
  }

  if (raw.eventType !== undefined) {
    const eventType = validateBoundedString(raw.eventType)
    if (eventType === null) {
      return { ok: false, error: "Invalid eventType" }
    }
    entry.eventType = eventType
  }

  if (raw.eventTarget !== undefined) {
    const eventTarget = validateBoundedString(raw.eventTarget)
    if (eventTarget === null) {
      return { ok: false, error: "Invalid eventTarget" }
    }
    entry.eventTarget = eventTarget
  }

  return { ok: true, entry }
}

export async function readBoundedRequestBody(
  request: Request,
  maxBytes: number = MAX_PERFORMANCE_LOG_BYTES,
): Promise<BodyReadResult> {
  const contentLengthHeader = request.headers.get("content-length")
  if (contentLengthHeader !== null) {
    const declaredBytes = Number.parseInt(contentLengthHeader, 10)
    if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
      return { ok: false, status: 413, error: "Payload too large" }
    }
  }

  if (!request.body) {
    return { ok: true, text: "" }
  }

  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let totalBytes = 0

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue

      totalBytes += value.byteLength
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {})
        return { ok: false, status: 413, error: "Payload too large" }
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }

  const combined = new Uint8Array(totalBytes)
  let offset = 0
  for (const chunk of chunks) {
    combined.set(chunk, offset)
    offset += chunk.byteLength
  }

  return {
    ok: true,
    text: new TextDecoder("utf-8").decode(combined),
  }
}

export function extractClientRateLimitKey(headers: Headers): string {
  const forwardedFor = headers.get("x-forwarded-for")
  const candidate =
    forwardedFor?.split(",")[0]?.trim() ||
    headers.get("x-real-ip")?.trim() ||
    ""

  if (
    candidate.length >= 1 &&
    candidate.length <= 64 &&
    CLIENT_KEY_PATTERN.test(candidate)
  ) {
    return candidate
  }

  return "anonymous"
}

export class PerformanceRateLimiter {
  private readonly maxRequests: number
  private readonly windowMs: number
  private readonly maxClients: number
  private readonly buckets = new Map<string, RateLimitBucket>()

  constructor(options: RateLimiterOptions = {}) {
    this.maxRequests = options.maxRequests ?? DEFAULT_RATE_LIMIT_MAX_REQUESTS
    this.windowMs = options.windowMs ?? DEFAULT_RATE_LIMIT_WINDOW_MS
    this.maxClients = options.maxClients ?? DEFAULT_RATE_LIMIT_MAX_CLIENTS
  }

  check(clientKey: string, now: number = Date.now()): RateLimitCheckResult {
    const existing = this.buckets.get(clientKey)
    if (existing && now < existing.resetAt) {
      if (existing.count >= this.maxRequests) {
        const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000))
        return { allowed: false, retryAfterSeconds }
      }
      existing.count += 1
      return { allowed: true, retryAfterSeconds: 0 }
    }

    if (existing) {
      this.buckets.delete(clientKey)
    }

    if (this.buckets.size >= this.maxClients) {
      this.evictExpired(now)
      if (this.buckets.size >= this.maxClients) {
        const oldestKey = this.buckets.keys().next().value
        if (oldestKey !== undefined) {
          this.buckets.delete(oldestKey)
        }
      }
    }

    this.buckets.set(clientKey, {
      count: 1,
      resetAt: now + this.windowMs,
    })

    return { allowed: true, retryAfterSeconds: 0 }
  }

  get size(): number {
    return this.buckets.size
  }

  clear(): void {
    this.buckets.clear()
  }

  private evictExpired(now: number): void {
    for (const [key, bucket] of this.buckets) {
      if (now >= bucket.resetAt) {
        this.buckets.delete(key)
      }
    }
  }
}

export const defaultPerformanceRateLimiter = new PerformanceRateLimiter()
