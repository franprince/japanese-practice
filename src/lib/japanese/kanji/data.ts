import { openDb, STORE_KANJI } from "@/lib/core/db"
import { shuffleArray } from "@/lib/core/random"
import type { KanjiEntry } from "@/types/japanese"

export type { KanjiEntry, KanjiDifficulty } from "@/types/japanese"

const CACHE_PREFIX = "kanji-level-"
const CACHE_EXPIRY_DAYS = 7
const CACHE_EXPIRY_MS = CACHE_EXPIRY_DAYS * 24 * 60 * 60 * 1000

export interface CachedKanjiData {
  data: KanjiEntry[]
  timestamp: number
}

const memoryCache: Record<string, Promise<KanjiEntry[]>> = {}

export async function runKanjiTransaction<T>(
  mode: IDBTransactionMode,
  execute: (store: IDBObjectStore) => IDBRequest<T>,
  openDatabase: () => Promise<IDBDatabase> = openDb,
): Promise<T> {
  const db = await openDatabase()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE_KANJI, mode)
      const store = tx.objectStore(STORE_KANJI)
      const req = execute(store)

      tx.oncomplete = () => resolve(req.result)
      tx.onerror = () =>
        reject(tx.error ?? req.error ?? new Error("Kanji IndexedDB transaction error"))
      tx.onabort = () =>
        reject(tx.error ?? req.error ?? new Error("Kanji IndexedDB transaction aborted"))
      req.onerror = () =>
        reject(req.error ?? tx.error ?? new Error("Kanji IndexedDB request error"))
    })
  } finally {
    db.close()
  }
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
    if (!cached || !Array.isArray(cached.data) || typeof cached.timestamp !== "number") {
      return null
    }
    if (now() - cached.timestamp > CACHE_EXPIRY_MS) {
      return null
    }
    return cached.data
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

async function fetchWithRetry(url: string, maxRetries = 3): Promise<Response> {
  let lastError: Error | null = null

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      const response = await fetch(url)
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

async function loadLevel(level: string): Promise<KanjiEntry[]> {
  if (memoryCache[level]) return memoryCache[level]

  memoryCache[level] = (async () => {
    const cached = await readKanjiCache(level).catch(() => null)
    if (cached) return cached

    try {
      const res = await fetchWithRetry(`/kanji-${level}.json`)
      const data = (await res.json()) as KanjiEntry[]

      writeKanjiCache(level, data).catch(console.error)

      return data
    } catch (err) {
      delete memoryCache[level]
      throw err
    }
  })()

  return memoryCache[level]
}

export async function loadKanjiByLevels(levels: string[]): Promise<KanjiEntry[]> {
  const promises = levels.map(level => loadLevel(level))
  const results = await Promise.all(promises)
  return results.flat()
}

export function getRandomKanji(list: KanjiEntry[], exclude?: KanjiEntry): KanjiEntry {
  if (!list.length) throw new Error("Kanji list is empty")
  const candidates = exclude ? list.filter(k => k.char !== exclude.char) : list
  // Fall back to the full list if excluding leaves nothing (e.g. a
  // single-entry list equal to `exclude`) rather than hanging forever.
  const pool = candidates.length ? candidates : list
  return pool[Math.floor(Math.random() * pool.length)]!
}

export function getRandomOptions(list: KanjiEntry[], correct: KanjiEntry, count = 3): KanjiEntry[] {
  const options: KanjiEntry[] = [correct]
  const readingKey = (entry: KanjiEntry) => entry.reading?.trim() ?? ""
  let available = list.filter(
    k => k.char !== correct.char && readingKey(k) !== "" && readingKey(k) !== readingKey(correct),
  )

  while (options.length < count && available.length > 0) {
    const randomIndex = Math.floor(Math.random() * available.length)
    const option = available[randomIndex]!
    options.push(option)
    // Readings are the answer shown at every difficulty. Alternate characters
    // with the same reading cannot be distinguishable distractors.
    available = available.filter(
      k => k.char !== option.char && readingKey(k) !== readingKey(option),
    )
  }

  return shuffleArray(options)
}
