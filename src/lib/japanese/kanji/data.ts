import { openDb, runDbBatchTransaction, runDbTransaction, STORE_KANJI } from "@/lib/core/db"
import { shuffleArray } from "@/lib/core/random"
import type { KanjiEntry } from "@/types/japanese"

export type { KanjiEntry, KanjiDifficulty } from "@/types/japanese"

const CACHE_PREFIX = "kanji-level-v2-"
const CACHE_EXPIRY_DAYS = 7
const CACHE_EXPIRY_MS = CACHE_EXPIRY_DAYS * 24 * 60 * 60 * 1000

export interface CachedKanjiData {
  data: KanjiEntry[]
  timestamp: number
}

const memoryCache: Record<string, Promise<KanjiEntry[]>> = {}

export function seedKanjiMemoryCache(level: string, entries: KanjiEntry[]): void {
  if (!entries.length || memoryCache[level]) return
  memoryCache[level] = Promise.resolve(entries)
}

export function clearKanjiMemoryCache(): void {
  for (const key of Object.keys(memoryCache)) {
    delete memoryCache[key]
  }
}

function extractValidCachedKanji(
  cached: CachedKanjiData | undefined,
  now: number,
): KanjiEntry[] | null {
  if (!cached || !Array.isArray(cached.data) || typeof cached.timestamp !== "number") {
    return null
  }
  if (now - cached.timestamp > CACHE_EXPIRY_MS) {
    return null
  }
  return cached.data
}

export function runKanjiTransaction<T>(
  mode: IDBTransactionMode,
  execute: (store: IDBObjectStore) => IDBRequest<T>,
  openDatabase: () => Promise<IDBDatabase> = openDb,
): Promise<T> {
  return runDbTransaction(STORE_KANJI, mode, execute, openDatabase)
}

export async function readKanjiCache(
  level: string,
  openDatabase: () => Promise<IDBDatabase> = openDb,
  now: () => number = Date.now,
): Promise<KanjiEntry[] | null> {
  if (openDatabase === openDb && typeof indexedDB === "undefined") return null
  try {
    const cached = await runKanjiTransaction<CachedKanjiData | undefined>(
      "readonly",
      store => store.get(CACHE_PREFIX + level),
      openDatabase,
    )
    return extractValidCachedKanji(cached, now())
  } catch (error) {
    console.error(`Kanji cache read failed for level ${level}`, error)
    return null
  }
}

export async function writeKanjiCache(
  level: string,
  data: KanjiEntry[],
  openDatabase: () => Promise<IDBDatabase> = openDb,
  now: () => number = Date.now,
): Promise<void> {
  if (openDatabase === openDb && typeof indexedDB === "undefined") return
  try {
    const cachedData: CachedKanjiData = {
      data,
      timestamp: now(),
    }
    await runKanjiTransaction(
      "readwrite",
      store => store.put(cachedData, CACHE_PREFIX + level),
      openDatabase,
    )
  } catch (error) {
    console.error(`Kanji cache write failed for level ${level}`, error)
  }
}

async function readKanjiCacheBatch(
  levels: string[],
  openDatabase: () => Promise<IDBDatabase> = openDb,
  now: () => number = Date.now,
): Promise<Map<string, KanjiEntry[]>> {
  const hits = new Map<string, KanjiEntry[]>()
  if (!levels.length || (openDatabase === openDb && typeof indexedDB === "undefined")) {
    return hits
  }
  try {
    const results = await runDbBatchTransaction<CachedKanjiData | undefined>(
      STORE_KANJI,
      "readonly",
      store => levels.map(level => store.get(CACHE_PREFIX + level)),
      openDatabase,
    )
    const currentTime = now()
    for (let i = 0; i < levels.length; i++) {
      const valid = extractValidCachedKanji(results[i], currentTime)
      if (valid) {
        hits.set(levels[i]!, valid)
      }
    }
  } catch (error) {
    console.error("Kanji cache batch read failed", error)
  }
  return hits
}

async function writeKanjiCacheBatch(
  entries: Array<[string, KanjiEntry[]]>,
  openDatabase: () => Promise<IDBDatabase> = openDb,
  now: () => number = Date.now,
): Promise<void> {
  if (!entries.length || (openDatabase === openDb && typeof indexedDB === "undefined")) {
    return
  }
  try {
    const timestamp = now()
    await runDbBatchTransaction(
      STORE_KANJI,
      "readwrite",
      store =>
        entries.map(([level, data]) =>
          store.put({ data, timestamp } satisfies CachedKanjiData, CACHE_PREFIX + level),
        ),
      openDatabase,
    )
  } catch (error) {
    console.error("Kanji cache batch write failed", error)
  }
}

async function fetchWithRetry(url: string, maxRetries = 3): Promise<Response> {
  let lastError: Error | null = null

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      // On an IndexedDB miss, refresh the HTTP cache too. Its lifetime
      // can span a dataset revision even when the IndexedDB key changes.
      const response = await fetch(url, { cache: "reload" })
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      return response
    } catch (error) {
      lastError = error as Error
      if (attempt < maxRetries - 1) {
        const delay = Math.pow(2, attempt) * 1000
        await new Promise(resolve => setTimeout(resolve, delay))
      }
    }
  }

  throw lastError || new Error("Failed to fetch kanji data")
}

export async function loadKanjiByLevels(levels: string[]): Promise<KanjiEntry[]> {
  const uncachedLevels = [...new Set(levels)].filter(level => !memoryCache[level])

  if (uncachedLevels.length > 0) {
    const deferreds = new Map<
      string,
      { resolve: (entries: KanjiEntry[]) => void; reject: (reason: unknown) => void }
    >()

    for (const level of uncachedLevels) {
      memoryCache[level] = new Promise<KanjiEntry[]>((resolve, reject) => {
        deferreds.set(level, { resolve, reject })
      })
    }

    void (async () => {
      try {
        const cachedMap = await readKanjiCacheBatch(uncachedLevels)
        const misses: string[] = []
        for (const level of uncachedLevels) {
          const hit = cachedMap.get(level)
          if (hit) {
            deferreds.get(level)!.resolve(hit)
          } else {
            misses.push(level)
          }
        }

        if (misses.length === 0) return

        const settled = await Promise.allSettled(
          misses.map(async level => {
            const res = await fetchWithRetry(`/kanji-${level}.json`)
            const data = (await res.json()) as KanjiEntry[]
            return [level, data] as [string, KanjiEntry[]]
          }),
        )

        const toWrite: Array<[string, KanjiEntry[]]> = []
        for (let i = 0; i < misses.length; i++) {
          const level = misses[i]!
          const outcome = settled[i]!
          if (outcome.status === "fulfilled") {
            toWrite.push(outcome.value)
          } else {
            delete memoryCache[level]
            deferreds.get(level)!.reject(outcome.reason)
          }
        }

        if (toWrite.length > 0) {
          for (const [level, data] of toWrite) {
            deferreds.get(level)!.resolve(data)
          }
          void writeKanjiCacheBatch(toWrite)
        }
      } catch (error) {
        for (const level of uncachedLevels) {
          delete memoryCache[level]
          deferreds.get(level)?.reject(error)
        }
      }
    })()
  }

  const results = await Promise.all(levels.map(level => memoryCache[level]!))
  return results.flat()
}

export function getRandomKanji(list: KanjiEntry[], exclude?: KanjiEntry, random: () => number = Math.random): KanjiEntry {
  if (!list.length) throw new Error("Kanji list is empty")
  const candidates = exclude ? list.filter(k => k.char !== exclude.char) : list
  // Fall back to the full list if excluding leaves nothing (e.g. a
  // single-entry list equal to `exclude`) rather than hanging forever.
  const pool = candidates.length ? candidates : list
  return pool[Math.floor(random() * pool.length)]!
}

export function getRandomOptions(list: KanjiEntry[], correct: KanjiEntry, count = 3, random: () => number = Math.random): KanjiEntry[] {
  const options: KanjiEntry[] = [correct]
  const readingKey = (entry: KanjiEntry) => entry.reading?.trim() ?? ""
  let available = list.filter(
    k => k.char !== correct.char && readingKey(k) !== "" && readingKey(k) !== readingKey(correct),
  )

  while (options.length < count && available.length > 0) {
    const randomIndex = Math.floor(random() * available.length)
    const option = available[randomIndex]!
    options.push(option)
    // Readings are the answer shown at every difficulty. Alternate characters
    // with the same reading cannot be distinguishable distractors.
    available = available.filter(
      k => k.char !== option.char && readingKey(k) !== readingKey(option),
    )
  }

  return shuffleArray(options, random)
}
