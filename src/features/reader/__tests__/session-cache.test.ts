import { afterEach, describe, expect, it } from 'bun:test'
import { BoundedSessionCache, getSessionStorage } from '../lib/session-cache'
import { vi } from './vi'

function withMockSessionStorage(mockStorage: Storage | undefined, run: () => void): void {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  try {
    Object.defineProperty(globalThis, 'sessionStorage', {
      configurable: true,
      get() {
        return mockStorage
      },
    })
    run()
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'sessionStorage', descriptor)
  }
}

function createMemoryStorage(onSetItem?: (key: string, value: string, store: Map<string, string>) => void): Storage {
  const store = new Map<string, string>()
  return {
    get length() {
      return store.size
    },
    clear() {
      store.clear()
    },
    getItem(k: string) {
      return store.get(k) ?? null
    },
    key(index: number) {
      return [...store.keys()][index] ?? null
    },
    removeItem(k: string) {
      store.delete(k)
    },
    setItem(k: string, value: string) {
      if (onSetItem) {
        onSetItem(k, value, store)
      } else {
        store.set(k, value)
      }
    },
  }
}
const isString = (value: unknown): value is string => typeof value === 'string'
const isNullableString = (value: unknown): value is string | null => value === null || typeof value === 'string'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  sessionStorage.clear()
})

describe('getSessionStorage', () => {
  it('returns global sessionStorage when available', () => {
    expect(getSessionStorage()).toBe(sessionStorage)
  })

  it('returns null when sessionStorage is undefined or throws on access', () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
    try {
      Object.defineProperty(globalThis, 'sessionStorage', {
        configurable: true,
        get() {
          return undefined
        },
      })
      expect(getSessionStorage()).toBeNull()

      Object.defineProperty(globalThis, 'sessionStorage', {
        configurable: true,
        get() {
          throw new Error('SecurityError')
        },
      })
      expect(getSessionStorage()).toBeNull()
    } finally {
      if (descriptor) Object.defineProperty(globalThis, 'sessionStorage', descriptor)
    }
  })
})

describe('BoundedSessionCache (non-TTL mode)', () => {
  const key = 'test-cache-non-ttl'

  it('persists and hydrates [key, value] pairs without expiresAt fields', () => {
    const cache = new BoundedSessionCache<string>({
      storageKey: key,
      maxEntries: 10,
      maxBytes: 4096,
      validate: isString,
    })

    cache.set('a', 'alpha')
    cache.set('b', 'beta')

    const raw = sessionStorage.getItem(key)
    expect(raw).not.toBeNull()
    expect(JSON.parse(raw!)).toEqual([
      ['a', 'alpha'],
      ['b', 'beta'],
    ])

    // Fresh instance lazily hydrates from sessionStorage.
    const reloaded = new BoundedSessionCache<string>({
      storageKey: key,
      maxEntries: 10,
      maxBytes: 4096,
      validate: isString,
    })
    expect(reloaded.get('a')).toEqual({ hit: true, value: 'alpha' })
    expect(reloaded.get('b')).toEqual({ hit: true, value: 'beta' })
    expect(reloaded.get('missing')).toEqual({ hit: false })
  })

  it('setMany inserts entries in order with a single sessionStorage write', () => {
    let writes = 0
    const storage = createMemoryStorage((k, value, store) => {
      writes++
      store.set(k, value)
    })
    withMockSessionStorage(storage, () => {
      const cache = new BoundedSessionCache<string>({
        storageKey: key,
        maxEntries: 2,
        maxBytes: 4096,
        validate: isString,
      })
      cache.set('a', 'alpha')
      writes = 0

      cache.setMany([
        ['b', 'beta'],
        ['c', 'gamma'],
      ])
      expect(writes).toBe(1)
      expect(JSON.parse(storage.getItem(key)!)).toEqual([
        ['b', 'beta'],
        ['c', 'gamma'],
      ])

      cache.setMany([])
      expect(writes).toBe(1)
      expect(cache.get('a')).toEqual({ hit: false })
    })
  })

  it('removes non-array JSON, ignores invalid items, and survives malformed JSON', () => {
    sessionStorage.setItem(key, JSON.stringify({ not: 'an-array' }))
    const cache1 = new BoundedSessionCache<string>({
      storageKey: key,
      maxEntries: 10,
      maxBytes: 4096,
      validate: isString,
    })
    expect(cache1.get('not')).toEqual({ hit: false })
    expect(sessionStorage.getItem(key)).toBeNull()

    sessionStorage.setItem(
      key,
      JSON.stringify([
        ['valid', 'ok'],
        ['bad-value', 123],
        [42, 'bad-key'],
        ['wrong-length'],
      ]),
    )
    const cache2 = new BoundedSessionCache<string>({
      storageKey: key,
      maxEntries: 10,
      maxBytes: 4096,
      validate: isString,
    })
    expect(cache2.get('valid')).toEqual({ hit: true, value: 'ok' })
    expect(cache2.get('bad-value')).toEqual({ hit: false })

    sessionStorage.setItem(key, '{not valid json')
    const cache3 = new BoundedSessionCache<string>({
      storageKey: key,
      maxEntries: 10,
      maxBytes: 4096,
      validate: isString,
    })
    expect(cache3.get('valid')).toEqual({ hit: false })
  })
})

describe('BoundedSessionCache (TTL mode)', () => {
  const key = 'test-cache-ttl'

  it('persists [key, { value, expiresAt }] pairs, distinguishes null hits from misses, and expires entries', () => {
    let now = 1_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)

    const cache = new BoundedSessionCache<string | null>({
      storageKey: key,
      maxEntries: 10,
      maxBytes: 4096,
      validate: isNullableString,
      ttl: true,
    })

    cache.set('hit', 'lyrics', 10_000)
    cache.set('miss', null, 5_000)
    cache.set('ignored-zero', 'nope', 0)
    cache.set('ignored-missing', 'nope')

    expect(JSON.parse(sessionStorage.getItem(key)!)).toEqual([
      ['hit', { value: 'lyrics', expiresAt: 1_010_000 }],
      ['miss', { value: null, expiresAt: 1_005_000 }],
    ])

    expect(cache.get('miss')).toEqual({ hit: true, value: null })
    expect(cache.get('absent')).toEqual({ hit: false })
    expect(cache.get('ignored-zero')).toEqual({ hit: false })
    expect(cache.get('ignored-missing')).toEqual({ hit: false })

    // Expire the short-lived miss while keeping the hit.
    now = 1_005_000
    expect(cache.get('miss')).toEqual({ hit: false })
    expect(cache.get('hit')).toEqual({ hit: true, value: 'lyrics' })
    expect(JSON.parse(sessionStorage.getItem(key)!)).toEqual([['hit', { value: 'lyrics', expiresAt: 1_010_000 }]])

    // Hydrating after expiry skips expired entries.
    now = 1_010_001
    const reloaded = new BoundedSessionCache<string | null>({
      storageKey: key,
      maxEntries: 10,
      maxBytes: 4096,
      validate: isNullableString,
      ttl: true,
    })
    expect(reloaded.get('hit')).toEqual({ hit: false })
  })
})

describe('BoundedSessionCache (LRU, bounds, quota recovery, and clear)', () => {
  const key = 'test-cache-bounds'

  it('promotes entries on get() and set() and evicts oldest beyond maxEntries', () => {
    const cache = new BoundedSessionCache<string>({
      storageKey: key,
      maxEntries: 2,
      maxBytes: 4096,
      validate: isString,
    })

    cache.set('a', '1')
    cache.set('b', '2')
    // Promote 'a' via read; 'b' becomes oldest.
    expect(cache.get('a')).toEqual({ hit: true, value: '1' })
    cache.set('c', '3')

    expect(cache.get('b')).toEqual({ hit: false })
    expect(cache.get('a')).toEqual({ hit: true, value: '1' })
    expect(cache.get('c')).toEqual({ hit: true, value: '3' })

    // Promote 'a' via write; 'c' becomes oldest.
    cache.set('a', '1-updated')
    cache.set('d', '4')
    expect(cache.get('c')).toEqual({ hit: false })
    expect(cache.get('a')).toEqual({ hit: true, value: '1-updated' })
    expect(cache.get('d')).toEqual({ hit: true, value: '4' })
  })

  it('enforces UTF-8 byte limits on multi-byte strings', () => {
    // Each kanji is 3 UTF-8 bytes; [["k1","花鬘花鬘"],["k2","花鬘花鬘"]] is 47 bytes.
    const cache = new BoundedSessionCache<string>({
      storageKey: key,
      maxEntries: 10,
      maxBytes: 35,
      validate: isString,
    })

    cache.set('k1', '花鬘花鬘')
    cache.set('k2', '花鬘花鬘')

    expect(cache.get('k1')).toEqual({ hit: false })
    expect(cache.get('k2')).toEqual({ hit: true, value: '花鬘花鬘' })
    expect(new TextEncoder().encode(sessionStorage.getItem(key)!).byteLength).toBeLessThanOrEqual(35)
  })

  it('evicts oldest entries incrementally on quota errors until storage write succeeds', () => {
    const attemptedLengths: number[] = []
    const storage = createMemoryStorage((k, value, store) => {
      if (k === key) {
        const parsed = JSON.parse(value) as unknown[]
        attemptedLengths.push(parsed.length)
        if (parsed.length > 2) {
          throw new Error('QuotaExceededError')
        }
      }
      store.set(k, value)
    })

    withMockSessionStorage(storage, () => {
      const cache = new BoundedSessionCache<string>({
        storageKey: key,
        maxEntries: 10,
        maxBytes: 4096,
        validate: isString,
      })

      cache.set('a', 'one')
      cache.set('b', 'two')
      attemptedLengths.length = 0

      cache.set('c', 'three')

      // Tried 3 entries (failed), then evicted oldest 'a' and succeeded with 2 entries ('b', 'c').
      expect(attemptedLengths).toEqual([3, 2])
      expect(JSON.parse(storage.getItem(key)!)).toEqual([
        ['b', 'two'],
        ['c', 'three'],
      ])
      expect(cache.get('a')).toEqual({ hit: false })
      expect(cache.get('b')).toEqual({ hit: true, value: 'two' })
      expect(cache.get('c')).toEqual({ hit: true, value: 'three' })
    })
  })

  it('keeps the in-memory cache intact when sessionStorage stays full/blocked', () => {
    let writeAttempts = 0
    const storage = createMemoryStorage(() => {
      writeAttempts += 1
      throw new Error('QuotaExceededError')
    })

    withMockSessionStorage(storage, () => {
      const cache = new BoundedSessionCache<string>({
        storageKey: key,
        maxEntries: 10,
        maxBytes: 4096,
        validate: isString,
      })

      cache.set('a', 'one')
      cache.set('b', 'two')
      cache.set('c', 'three')

      expect(writeAttempts).toBeGreaterThan(0)
      expect(storage.getItem(key)).toBeNull()
      expect(cache.get('a')).toEqual({ hit: true, value: 'one' })
      expect(cache.get('b')).toEqual({ hit: true, value: 'two' })
      expect(cache.get('c')).toEqual({ hit: true, value: 'three' })
    })
  })

  it('clears in-memory entries, storage key, and hydration state on clear()', () => {
    const cache = new BoundedSessionCache<string>({
      storageKey: key,
      maxEntries: 10,
      maxBytes: 4096,
      validate: isString,
    })

    cache.set('a', 'one')
    expect(sessionStorage.getItem(key)).not.toBeNull()

    cache.clear()
    expect(sessionStorage.getItem(key)).toBeNull()
    expect(cache.get('a')).toEqual({ hit: false })

    // Confirm clear() reset hydrated so a new storage value can be hydrated later.
    cache.clear()
    sessionStorage.setItem(key, JSON.stringify([['fresh', 'value']]))
    expect(cache.get('fresh')).toEqual({ hit: true, value: 'value' })
  })
})
