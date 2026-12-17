// Bounded in-memory cache and in-flight request deduplicator for Spotify embed TrackMeta.
// Keeps successful embed scrapes warm across metadata -> lyrics requests without caching failures
// or letting one caller's abort cancel a shared upstream fetch awaited by another caller.

export interface TrackMeta {
  title?: string
  artists: string[]
  durationSec?: number
  thumbnail?: string
}

export const TRACK_META_TTL_MS = 10 * 60_000
export const TRACK_META_MAX_ENTRIES = 500

interface CacheEntry {
  value: TrackMeta
  expiresAt: number
}

interface InFlightEntry {
  controller: AbortController
  waiters: number
  promise: Promise<TrackMeta | undefined>
}

export interface TrackMetaCacheOptions {
  ttlMs?: number
  maxEntries?: number
  now?: () => number
}

export interface TrackMetaCache {
  getOrFetch: (
    key: string,
    fetcher: (signal: AbortSignal) => Promise<TrackMeta | undefined>,
    signal?: AbortSignal,
  ) => Promise<TrackMeta | undefined>
  clear: () => void
  size: () => number
}

export function createTrackMetaCache(options: TrackMetaCacheOptions = {}): TrackMetaCache {
  const ttlMs = options.ttlMs ?? TRACK_META_TTL_MS
  const maxEntries = options.maxEntries ?? TRACK_META_MAX_ENTRIES
  const now = options.now ?? Date.now

  const cache = new Map<string, CacheEntry>()
  const inFlight = new Map<string, InFlightEntry>()

  const getCached = (key: string): TrackMeta | undefined => {
    const entry = cache.get(key)
    if (!entry) return undefined
    if (entry.expiresAt <= now()) {
      cache.delete(key)
      return undefined
    }
    return entry.value
  }

  const setCached = (key: string, value: TrackMeta): void => {
    if (maxEntries <= 0 || ttlMs <= 0) return
    const currentNow = now()
    if (cache.has(key)) {
      cache.delete(key)
    } else if (cache.size >= maxEntries) {
      for (const [k, entry] of cache) {
        if (entry.expiresAt <= currentNow) cache.delete(k)
      }
      while (cache.size >= maxEntries) {
        const oldestKey = cache.keys().next().value
        if (oldestKey === undefined) break
        cache.delete(oldestKey)
      }
    }
    cache.set(key, { value, expiresAt: currentNow + ttlMs })
  }

  const awaitShared = async (entry: InFlightEntry, key: string, signal?: AbortSignal): Promise<TrackMeta | undefined> => {
    if (signal?.aborted) return undefined
    entry.waiters += 1
    let released = false

    const release = (abortIfEmpty: boolean) => {
      if (released) return
      released = true
      entry.waiters -= 1
      if (abortIfEmpty && entry.waiters <= 0) {
        if (inFlight.get(key) === entry) inFlight.delete(key)
        if (!entry.controller.signal.aborted) entry.controller.abort()
      }
    }

    if (!signal) {
      try {
        return await entry.promise
      } finally {
        release(false)
      }
    }

    return await new Promise<TrackMeta | undefined>((resolve) => {
      const onAbort = () => {
        release(true)
        resolve(undefined)
      }
      signal.addEventListener('abort', onAbort, { once: true })
      void entry.promise.then(
        (value) => {
          signal.removeEventListener('abort', onAbort)
          release(false)
          resolve(signal.aborted ? undefined : value)
        },
        () => {
          signal.removeEventListener('abort', onAbort)
          release(false)
          resolve(undefined)
        },
      )
    })
  }

  const getOrFetch = async (
    key: string,
    fetcher: (signal: AbortSignal) => Promise<TrackMeta | undefined>,
    signal?: AbortSignal,
  ): Promise<TrackMeta | undefined> => {
    if (signal?.aborted) return undefined

    const cached = getCached(key)
    if (cached !== undefined) return cached

    let entry = inFlight.get(key)
    if (!entry) {
      const controller = new AbortController()
      const created: InFlightEntry = {
        controller,
        waiters: 0,
        promise: Promise.resolve(undefined),
      }
      inFlight.set(key, created)
      created.promise = (async () => {
        try {
          const result = await fetcher(controller.signal)
          if (result !== undefined && inFlight.get(key) === created) {
            setCached(key, result)
          }
          return result
        } catch {
          return undefined
        } finally {
          if (inFlight.get(key) === created) inFlight.delete(key)
        }
      })()
      entry = created
    }

    return awaitShared(entry, key, signal)
  }

  const clear = (): void => {
    for (const entry of inFlight.values()) {
      if (!entry.controller.signal.aborted) entry.controller.abort()
    }
    inFlight.clear()
    cache.clear()
  }

  return {
    getOrFetch,
    clear,
    size: () => cache.size,
  }
}

export const trackMetaCache = createTrackMetaCache()

/** Clears cached Spotify embed metadata and aborts any in-flight entries. Intended for unit tests. */
export function resetTrackMetaCache(): void {
  trackMetaCache.clear()
}
