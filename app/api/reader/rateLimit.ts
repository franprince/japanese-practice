// Shared rate limiting and query-parameter canonicalization for reader API routes.
// Uses Upstash/Vercel KV REST when configured, with an in-memory sliding-window fallback
// for standalone deployments and local development.

export interface RateLimitRule {
  /** Logical route name used to namespace buckets (e.g. "translate", "spotify"). */
  name: string
  /** Sliding window duration in milliseconds. */
  windowMs: number
  /** Maximum requests per client IP within `windowMs`. */
  maxRequests: number
  /** Maximum requests globally across all clients within `windowMs`. */
  globalMaxRequests: number
  /** Optional per-IP cost budget (e.g. characters) within `windowMs`. */
  maxCost?: number
  /** Optional global cost budget within `windowMs`. */
  globalMaxCost?: number
}

interface WindowEntry {
  timestamp: number
  cost: number
}

interface LimitResult {
  allowed: boolean
  retryAfterSec: number
}

const MAX_BUCKETS = 2000
const REDIS_TIMEOUT_MS = 1500
const MAX_IP_LENGTH = 128

const memoryBuckets = new Map<string, WindowEntry[]>()

/**
 * Returns true if `params` contains any key outside `allowed` or any duplicated parameter key.
 * Rejecting unknown or duplicate keys prevents callers from bypassing CDN caching.
 */
export function hasUnexpectedParams(params: URLSearchParams, allowed: ReadonlySet<string>): boolean {
  const seen = new Set<string>()
  for (const key of params.keys()) {
    if (!allowed.has(key) || seen.has(key)) return true
    seen.add(key)
  }
  return false
}

/**
 * Extracts the client IP from trusted platform headers only (ignoring spoofable `X-Forwarded-For`).
 * Falls back to `"unknown"` when running without a trusted proxy (e.g. standalone/local).
 */
export function getClientIp(request?: Request): string {
  if (!request) return 'unknown'
  for (const header of ['x-vercel-forwarded-for', 'cf-connecting-ip', 'x-real-ip'] as const) {
    const raw = request.headers.get(header)
    if (!raw) continue
    const first = raw.split(',')[0]?.trim().toLowerCase()
    if (first && first.length <= MAX_IP_LENGTH) return first
  }
  return 'unknown'
}

function pruneExpired(entries: WindowEntry[], cutoff: number): void {
  let drop = 0
  while (drop < entries.length && entries[drop]!.timestamp <= cutoff) drop += 1
  if (drop > 0) entries.splice(0, drop)
}

function evictStaleBuckets(now: number, windowMs: number): void {
  if (memoryBuckets.size <= MAX_BUCKETS) return
  const cutoff = now - windowMs
  for (const [key, entries] of memoryBuckets) {
    pruneExpired(entries, cutoff)
    if (entries.length === 0) memoryBuckets.delete(key)
  }
  // If still above cap under an IP flood, drop oldest inserted buckets.
  while (memoryBuckets.size > MAX_BUCKETS) {
    const oldestKey = memoryBuckets.keys().next().value
    if (oldestKey === undefined) break
    memoryBuckets.delete(oldestKey)
  }
}

function checkMemoryBucket(
  key: string,
  now: number,
  windowMs: number,
  maxRequests: number,
  maxCost: number | undefined,
  cost: number,
): LimitResult {
  const cutoff = now - windowMs
  let entries = memoryBuckets.get(key)
  if (entries) {
    pruneExpired(entries, cutoff)
  } else {
    entries = []
    memoryBuckets.set(key, entries)
  }

  let retryMs = 0
  if (entries.length + 1 > maxRequests) {
    const needed = entries.length + 1 - maxRequests
    const expireEntry = entries[needed - 1]
    if (expireEntry) {
      retryMs = Math.max(retryMs, expireEntry.timestamp + windowMs - now)
    }
  }

  if (maxCost !== undefined) {
    const usedCost = entries.reduce((sum, entry) => sum + entry.cost, 0)
    if (usedCost + cost > maxCost) {
      let freed = 0
      for (const entry of entries) {
        freed += entry.cost
        if (usedCost - freed + cost <= maxCost) {
          retryMs = Math.max(retryMs, entry.timestamp + windowMs - now)
          break
        }
      }
      if (retryMs === 0) {
        retryMs = windowMs
      }
    }
  }

  if (retryMs > 0) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil(retryMs / 1000)) }
  }

  return { allowed: true, retryAfterSec: 0 }
}

function recordMemoryBucket(key: string, now: number, cost: number): void {
  const entries = memoryBuckets.get(key)
  if (entries) {
    entries.push({ timestamp: now, cost })
  } else {
    memoryBuckets.set(key, [{ timestamp: now, cost }])
  }
}

function checkMemoryLimit(ip: string, rule: RateLimitRule, cost: number, now: number): LimitResult {
  evictStaleBuckets(now, rule.windowMs)

  const ipKey = `ip:${rule.name}:${ip}`
  const globalKey = `global:${rule.name}`

  const ipCheck = checkMemoryBucket(ipKey, now, rule.windowMs, rule.maxRequests, rule.maxCost, cost)
  if (!ipCheck.allowed) return ipCheck

  const globalCheck = checkMemoryBucket(
    globalKey,
    now,
    rule.windowMs,
    rule.globalMaxRequests,
    rule.globalMaxCost,
    cost,
  )
  if (!globalCheck.allowed) return globalCheck

  recordMemoryBucket(ipKey, now, cost)
  recordMemoryBucket(globalKey, now, cost)
  return { allowed: true, retryAfterSec: 0 }
}

function getRedisConfig(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN
  if (!url || !token) return null
  return { url: url.replace(/\/+$/, ''), token }
}

async function checkRedisLimit(
  config: { url: string; token: string },
  ip: string,
  rule: RateLimitRule,
  cost: number,
  now: number,
): Promise<LimitResult | null> {
  const windowId = Math.floor(now / rule.windowMs)
  const windowEnd = (windowId + 1) * rule.windowMs
  const ttlMs = Math.max(1000, windowEnd - now + 1000)

  const ipReqKey = `rl:${rule.name}:ip:${ip}:req:${windowId}`
  const globalReqKey = `rl:${rule.name}:global:req:${windowId}`
  const commands: (string | number)[][] = [
    ['INCRBY', ipReqKey, 1],
    ['PEXPIRE', ipReqKey, ttlMs, 'NX'],
    ['INCRBY', globalReqKey, 1],
    ['PEXPIRE', globalReqKey, ttlMs, 'NX'],
  ]

  const trackCost = rule.maxCost !== undefined || rule.globalMaxCost !== undefined
  if (trackCost && cost > 0) {
    const ipCostKey = `rl:${rule.name}:ip:${ip}:cost:${windowId}`
    const globalCostKey = `rl:${rule.name}:global:cost:${windowId}`
    commands.push(
      ['INCRBY', ipCostKey, cost],
      ['PEXPIRE', ipCostKey, ttlMs, 'NX'],
      ['INCRBY', globalCostKey, cost],
      ['PEXPIRE', globalCostKey, ttlMs, 'NX'],
    )
  }

  try {
    const res = await fetch(`${config.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(commands),
      signal: AbortSignal.timeout(REDIS_TIMEOUT_MS),
    })
    if (!res.ok) return null
    const data = (await res.json()) as { result?: unknown }[]
    if (!Array.isArray(data) || data.length < 4) return null

    const ipReqCount = Number(data[0]?.result)
    const globalReqCount = Number(data[2]?.result)
    if (!Number.isFinite(ipReqCount) || !Number.isFinite(globalReqCount)) return null

    const retryAfterSec = Math.max(1, Math.ceil((windowEnd - now) / 1000))
    if (ipReqCount > rule.maxRequests || globalReqCount > rule.globalMaxRequests) {
      return { allowed: false, retryAfterSec }
    }

    if (trackCost && cost > 0 && data.length >= 8) {
      const ipCostCount = Number(data[4]?.result)
      const globalCostCount = Number(data[6]?.result)
      if (!Number.isFinite(ipCostCount) || !Number.isFinite(globalCostCount)) return null
      if (
        (rule.maxCost !== undefined && ipCostCount > rule.maxCost) ||
        (rule.globalMaxCost !== undefined && globalCostCount > rule.globalMaxCost)
      ) {
        return { allowed: false, retryAfterSec }
      }
    }

    return { allowed: true, retryAfterSec: 0 }
  } catch {
    return null
  }
}

/**
 * Checks per-IP and global rate limits for a reader API request.
 * Returns an HTTP 429 Response with `Retry-After` when a limit is exceeded, or `null` when allowed.
 */
export async function checkRateLimit(
  request: Request | undefined,
  rule: RateLimitRule,
  cost = 0,
): Promise<Response | null> {
  const now = Date.now()
  const ip = getClientIp(request)
  const redis = getRedisConfig()

  const result =
    (redis ? await checkRedisLimit(redis, ip, rule, cost, now) : null) ??
    checkMemoryLimit(ip, rule, cost, now)

  if (!result.allowed) {
    return Response.json(
      { error: 'Too many requests, please try again later' },
      {
        status: 429,
        headers: {
          'Retry-After': String(result.retryAfterSec),
          'Cache-Control': 'no-store',
        },
      },
    )
  }

  return null
}

/** Clears all in-memory rate-limit buckets. Intended for unit tests. */
export function resetRateLimiters(): void {
  memoryBuckets.clear()
}
