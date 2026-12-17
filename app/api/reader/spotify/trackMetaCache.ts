// Bounded in-memory cache and in-flight request deduplicator for Spotify embed TrackMeta.
// Keeps successful embed scrapes warm across metadata -> lyrics requests without caching failures
// or letting one caller's abort cancel a shared upstream fetch awaited by another caller.

import { createOriginCache } from '../cache'

export interface TrackMeta {
  title?: string
  artists: string[]
  durationSec?: number
  thumbnail?: string
}

export const TRACK_META_TTL_MS = 10 * 60_000
export const TRACK_META_MAX_ENTRIES = 500
const TRACK_META_MAX_BYTES = 1024 * 1024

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
  const originCache = createOriginCache<TrackMeta | undefined>({
    maxEntries: options.maxEntries ?? TRACK_META_MAX_ENTRIES,
    maxBytes: TRACK_META_MAX_BYTES,
    defaultTtlMs: options.ttlMs ?? TRACK_META_TTL_MS,
    now: options.now,
  })

  const getOrFetch: TrackMetaCache['getOrFetch'] = async (key, fetcher, signal) => {
    if (signal?.aborted) return undefined

    try {
      return await originCache.getOrFetch(
        key,
        async (upstreamSignal) => {
          try {
            const value = await fetcher(upstreamSignal)
            return { value, cache: value !== undefined }
          } catch {
            return { value: undefined, cache: false }
          }
        },
        signal ? { signal } : undefined,
      )
    } catch {
      return undefined
    }
  }

  return {
    getOrFetch,
    clear: () => originCache.clear(),
    size: () => originCache.size,
  }
}

export const trackMetaCache = createTrackMetaCache()

/** Clears cached Spotify embed metadata and aborts any in-flight entries. Intended for unit tests. */
export function resetTrackMetaCache(): void {
  trackMetaCache.clear()
}
