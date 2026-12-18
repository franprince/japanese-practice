// Shared bounded sessionStorage LRU cache and safe storage wrapper for Reader modules.

const byteEncoder = new TextEncoder()
const byteLength = (text: string) => byteEncoder.encode(text).byteLength

export function getSessionStorage(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage
  } catch {
    return null
  }
}

export type SessionCacheHit<T> = { hit: true; value: T } | { hit: false }

export interface BoundedSessionCacheOptions<T> {
  storageKey: string
  maxEntries: number
  maxBytes: number
  validate: (value: unknown) => value is T
  /** When true, persists `[key, { value, expiresAt }]` pairs and enforces per-entry TTLs. */
  ttl?: boolean
}

interface CacheEntry<T> {
  value: T
  expiresAt?: number
}

export class BoundedSessionCache<T> {
  private readonly entries = new Map<string, CacheEntry<T>>()
  private hydrated = false
  private readonly storageKey: string
  private readonly maxEntries: number
  private readonly maxBytes: number
  private readonly validate: (value: unknown) => value is T
  private readonly ttl: boolean

  constructor(options: BoundedSessionCacheOptions<T>) {
    this.storageKey = options.storageKey
    this.maxEntries = options.maxEntries
    this.maxBytes = options.maxBytes
    this.validate = options.validate
    this.ttl = options.ttl ?? false
  }

  private toSerializableEntries(): [string, unknown][] {
    if (this.ttl) {
      return [...this.entries.entries()].map(([key, entry]) => [key, { value: entry.value, expiresAt: entry.expiresAt }])
    }
    return [...this.entries.entries()].map(([key, entry]) => [key, entry.value])
  }

  private serialize(): string {
    return JSON.stringify(this.toSerializableEntries())
  }

  private hydrate(): void {
    if (this.hydrated) return
    this.hydrated = true
    const storage = getSessionStorage()
    if (!storage) return
    try {
      const raw = storage.getItem(this.storageKey)
      if (!raw) return
      const parsed: unknown = JSON.parse(raw)
      if (!Array.isArray(parsed)) {
        storage.removeItem(this.storageKey)
        return
      }
      const now = Date.now()
      for (const item of parsed) {
        if (!Array.isArray(item) || item.length !== 2) continue
        const [key, rawEntry] = item as [unknown, unknown]
        if (typeof key !== 'string') continue
        if (this.ttl) {
          if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) continue
          const { value, expiresAt } = rawEntry as { value?: unknown; expiresAt?: unknown }
          if (typeof expiresAt !== 'number' || !Number.isFinite(expiresAt) || expiresAt <= now) continue
          if (!this.validate(value)) continue
          this.entries.set(key, { value, expiresAt })
        } else {
          if (!this.validate(rawEntry)) continue
          this.entries.set(key, { value: rawEntry })
        }
      }
      this.enforceBounds()
    } catch {
      // Ignore corrupted or inaccessible sessionStorage.
    }
  }

  private enforceBounds(): string {
    if (this.ttl) {
      const now = Date.now()
      for (const [key, entry] of this.entries) {
        if (entry.expiresAt !== undefined && entry.expiresAt <= now) {
          this.entries.delete(key)
        }
      }
    }
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value
      if (oldest === undefined) break
      this.entries.delete(oldest)
    }
    let serialized = this.serialize()
    while (this.entries.size > 0 && byteLength(serialized) > this.maxBytes) {
      const oldest = this.entries.keys().next().value
      if (oldest === undefined) break
      this.entries.delete(oldest)
      serialized = this.serialize()
    }
    return serialized
  }

  private persist(): void {
    const serialized = this.enforceBounds()
    const storage = getSessionStorage()
    if (!storage) return
    try {
      storage.setItem(this.storageKey, serialized)
    } catch {
      // Evict oldest entries incrementally on quota errors while keeping the in-memory map intact if storage remains full.
      const pending = this.toSerializableEntries()
      const evictedKeys: string[] = []
      while (pending.length > 1) {
        const dropped = pending.shift()
        if (!dropped) break
        evictedKeys.push(dropped[0])
        try {
          storage.setItem(this.storageKey, JSON.stringify(pending))
          for (const key of evictedKeys) {
            this.entries.delete(key)
          }
          return
        } catch {
          // Continue evicting.
        }
      }
    }
  }

  get(key: string): SessionCacheHit<T> {
    this.hydrate()
    const entry = this.entries.get(key)
    if (!entry) return { hit: false }
    if (this.ttl && entry.expiresAt !== undefined && entry.expiresAt <= Date.now()) {
      this.entries.delete(key)
      this.persist()
      return { hit: false }
    }
    this.entries.delete(key)
    this.entries.set(key, entry)
    return { hit: true, value: entry.value }
  }

  set(key: string, value: T, ttlMs?: number): void {
    this.setMany([[key, value]], ttlMs)
  }

  /** Inserts entries in iteration order (last is most recent) and persists once. */
  setMany(entries: Iterable<[string, T]>, ttlMs?: number): void {
    if (this.ttl && (ttlMs === undefined || ttlMs <= 0)) return
    this.hydrate()
    const expiresAt = this.ttl ? Date.now() + (ttlMs as number) : undefined
    let wrote = false
    for (const [key, value] of entries) {
      this.entries.delete(key)
      this.entries.set(key, expiresAt === undefined ? { value } : { value, expiresAt })
      wrote = true
    }
    if (wrote) this.persist()
  }

  clear(): void {
    this.entries.clear()
    this.hydrated = false
    const storage = getSessionStorage()
    try {
      storage?.removeItem(this.storageKey)
    } catch {
      // Ignore storage removal errors.
    }
  }
}
