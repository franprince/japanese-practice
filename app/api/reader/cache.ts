// Shared bounded in-process TTL + LRU cache with single-flight request deduplication
// for Reader API routes on standalone deployments.

export interface OriginCacheOptions<T> {
  /** Maximum number of entries retained in memory. */
  maxEntries: number
  /** Maximum estimated UTF-8 byte budget retained in memory across keys and values. */
  maxBytes: number
  /** Default time-to-live in milliseconds for cached entries. */
  defaultTtlMs: number
  /** Optional custom byte-size estimator for cached values. */
  sizeOf?: (value: T) => number
  /** Optional clock override for deterministic tests. */
  now?: () => number
}

export interface CacheLoadResult<T> {
  value: T
  /** When false, the result is returned to callers without writing to the cache. */
  cache: boolean
  /** Optional per-entry TTL override in milliseconds. */
  ttlMs?: number
}

interface CacheEntry<T> {
  value: T
  expiresAt: number
  bytes: number
}

interface InFlightEntry<T> {
  controller: AbortController
  waiters: number
  promise: Promise<CacheLoadResult<T>>
}

const encoder = new TextEncoder()

function defaultSizeOf(value: unknown): number {
  try {
    return encoder.encode(JSON.stringify(value) ?? '').byteLength
  } catch {
    return 0
  }
}

export interface OriginCache<T> {
  get(key: string): T | undefined
  set(key: string, value: T, ttlMs?: number): void
  getOrFetch(
    key: string,
    loader: (signal: AbortSignal) => Promise<CacheLoadResult<T>>,
    options?: { signal?: AbortSignal },
  ): Promise<T>
  clear(): void
  readonly size: number
  readonly bytes: number
}

const activeCaches = new Set<{ clear(): void }>()

export function createOriginCache<T>(options: OriginCacheOptions<T>): OriginCache<T> {
  const { maxEntries, maxBytes, defaultTtlMs } = options
  const sizeOf = options.sizeOf ?? defaultSizeOf
  const now = options.now ?? Date.now

  const entries = new Map<string, CacheEntry<T>>()
  const inFlight = new Map<string, InFlightEntry<T>>()
  let totalBytes = 0

  const removeEntry = (key: string, entry: CacheEntry<T>) => {
    entries.delete(key)
    totalBytes = Math.max(0, totalBytes - entry.bytes)
  }

  const pruneExpired = (currentTime: number) => {
    for (const [key, entry] of entries) {
      if (entry.expiresAt <= currentTime) {
        removeEntry(key, entry)
      }
    }
  }

  const get = (key: string): T | undefined => {
    const entry = entries.get(key)
    if (!entry) return undefined
    if (entry.expiresAt <= now()) {
      removeEntry(key, entry)
      return undefined
    }
    // Promote to most-recently-used position.
    entries.delete(key)
    entries.set(key, entry)
    return entry.value
  }

  const set = (key: string, value: T, ttlMs = defaultTtlMs): void => {
    if (ttlMs <= 0 || maxEntries <= 0 || maxBytes <= 0) return

    const existing = entries.get(key)
    if (existing) removeEntry(key, existing)

    const entryBytes = encoder.encode(key).byteLength + sizeOf(value)
    if (entryBytes > maxBytes) return

    const currentTime = now()
    pruneExpired(currentTime)

    while (entries.size >= maxEntries || totalBytes + entryBytes > maxBytes) {
      const oldest = entries.entries().next().value as [string, CacheEntry<T>] | undefined
      if (!oldest) break
      removeEntry(oldest[0], oldest[1])
    }

    entries.set(key, {
      value,
      expiresAt: currentTime + ttlMs,
      bytes: entryBytes,
    })
    totalBytes += entryBytes
  }

  const getOrFetch = async (
    key: string,
    loader: (signal: AbortSignal) => Promise<CacheLoadResult<T>>,
    fetchOptions?: { signal?: AbortSignal },
  ): Promise<T> => {
    const callerSignal = fetchOptions?.signal
    callerSignal?.throwIfAborted()

    const cached = get(key)
    if (cached !== undefined) return cached

    let flight = inFlight.get(key)
    if (!flight) {
      const controller = new AbortController()
      const entry: InFlightEntry<T> = {
        controller,
        waiters: 0,
        promise: Promise.resolve().then(() => loader(controller.signal)).then((result) => {
          if (result.cache && !controller.signal.aborted) {
            set(key, result.value, result.ttlMs ?? defaultTtlMs)
          }
          return result
        }),
      }
      inFlight.set(key, entry)
      // The catch keeps a loader rejection from surfacing as unhandled; waiters still see it on entry.promise.
      void entry.promise.finally(() => {
        if (inFlight.get(key) === entry) {
          inFlight.delete(key)
        }
      }).catch(() => {})
      flight = entry
    }

    flight.waiters += 1
    let settled = false
    let onAbort: (() => void) | undefined

    try {
      if (!callerSignal) {
        const result = await flight.promise
        return result.value
      }

      return await new Promise<T>((resolve, reject) => {
        onAbort = () => {
          if (settled) return
          settled = true
          flight!.waiters = Math.max(0, flight!.waiters - 1)
          if (flight!.waiters === 0 && !flight!.controller.signal.aborted) {
            if (inFlight.get(key) === flight) inFlight.delete(key)
            flight!.controller.abort(callerSignal.reason)
          }
          reject(callerSignal.reason ?? new DOMException('Aborted', 'AbortError'))
        }

        if (callerSignal.aborted) {
          onAbort()
          return
        }

        callerSignal.addEventListener('abort', onAbort, { once: true })

        flight!.promise.then(
          (result) => {
            if (settled) return
            settled = true
            flight!.waiters = Math.max(0, flight!.waiters - 1)
            resolve(result.value)
          },
          (error) => {
            if (settled) return
            settled = true
            flight!.waiters = Math.max(0, flight!.waiters - 1)
            reject(error)
          },
        )
      })
    } finally {
      if (onAbort && callerSignal) {
        callerSignal.removeEventListener('abort', onAbort)
      }
      if (!settled) {
        flight.waiters = Math.max(0, flight.waiters - 1)
      }
    }
  }

  const clear = () => {
    for (const flight of inFlight.values()) flight.controller.abort()
    entries.clear()
    inFlight.clear()
    totalBytes = 0
  }

  const cache: OriginCache<T> = {
    get,
    set,
    getOrFetch,
    clear,
    get size() {
      return entries.size
    },
    get bytes() {
      return totalBytes
    },
  }

  activeCaches.add(cache)
  return cache
}

/** Empty `no-store` response returned when the client aborts a cached Reader API request. */
export function abortedResponse(): Response {
  return Response.json({}, { headers: { 'Cache-Control': 'no-store' } })
}

/** Clears all registered Reader API origin caches. Intended for unit tests. */
export function resetOriginCaches(): void {
  for (const cache of activeCaches) {
    cache.clear()
  }
}
