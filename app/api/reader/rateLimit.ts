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
  const header = process.env.VERCEL === '1' ? 'x-vercel-forwarded-for' : process.env.READER_TRUSTED_IP_HEADER
  if (!header) return 'unknown'
  const first = request.headers.get(header)?.split(',')[0]?.trim().toLowerCase()
  return first && first.length <= MAX_IP_LENGTH ? first : 'unknown'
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
  // Check both bounded windows before charging either. Use a common Redis hash slot.
  const script = `
    local now, window, cost = tonumber(ARGV[1]), tonumber(ARGV[2]), tonumber(ARGV[3])
    local windows = {}
    for i, key in ipairs(KEYS) do
      local rows = cjson.decode(redis.call('GET', key) or '[]')
      local active, total = {}, cost
      for _, entry in ipairs(rows) do
        if entry[1] > now - window then
          table.insert(active, entry)
          total = total + entry[2]
        end
      end
      local countLimit, costLimit = tonumber(ARGV[2*i+2]), tonumber(ARGV[2*i+3])
      if cost > costLimit then return window end
      if #active >= countLimit or total > costLimit then
        for j, entry in ipairs(active) do
          total = total - entry[2]
          if #active - j < countLimit and total <= costLimit then
            return entry[1] + window - now
          end
        end
      end
      table.insert(active, {now, cost})
      windows[i] = active
    end
    for i, key in ipairs(KEYS) do
      redis.call('SET', key, cjson.encode(windows[i]), 'PX', window)
    end
    return 0
  `
  const prefix = `rl:{${rule.name}}`
  const commands = [
    'EVAL', script, 2, `${prefix}:ip:${ip}`, `${prefix}:global`, now, rule.windowMs, cost,
    rule.maxRequests, rule.maxCost ?? Number.MAX_SAFE_INTEGER,
    rule.globalMaxRequests, rule.globalMaxCost ?? Number.MAX_SAFE_INTEGER,
  ]

  try {
    const res = await fetch(config.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(commands),
      signal: AbortSignal.timeout(REDIS_TIMEOUT_MS),
    })
    if (!res.ok) return null
    const { result } = await res.json()
    if (typeof result !== 'number' || result < 0) return null
    return { allowed: result === 0, retryAfterSec: Math.ceil(result / 1000) }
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
      { error: 'Too many requests, please try again later', code: 'rate_limited' },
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
