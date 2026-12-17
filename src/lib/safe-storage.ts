/**
 * Shared error-guarded, runtime-validated client storage helpers.
 * Safe to call during SSR, in private/storage-restricted browsers, or with corrupted localStorage entries.
 */

export interface ReadJsonOptions {
  /** When true, removes the key from storage if its stored value is malformed JSON, null, or fails validation. */
  removeOnInvalid?: boolean
}

function getStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage
  } catch {
    return null
  }
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

export function isBoolean(value: unknown): value is boolean {
  return typeof value === "boolean"
}

export function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string")
}

export function isStringRecord(value: unknown): value is Record<string, string> {
  return isPlainObject(value) && Object.values(value).every((item) => typeof item === "string")
}

export function removeKey(key: string): boolean {
  const storage = getStorage()
  if (!storage) return false
  try {
    storage.removeItem(key)
    return true
  } catch {
    return false
  }
}

export function writeRaw(key: string, value: string): boolean {
  const storage = getStorage()
  if (!storage) return false
  try {
    storage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

export function writeJson(key: string, value: unknown): boolean {
  try {
    return writeRaw(key, JSON.stringify(value))
  } catch {
    return false
  }
}

export function readJson<T>(
  key: string,
  fallback: T,
  validate: (value: unknown) => value is T,
  options?: ReadJsonOptions,
): T {
  const storage = getStorage()
  if (!storage) return fallback

  let raw: string | null
  try {
    raw = storage.getItem(key)
  } catch {
    return fallback
  }

  if (raw === null) return fallback

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    if (options?.removeOnInvalid) removeKey(key)
    return fallback
  }

  if (parsed === null || !validate(parsed)) {
    if (options?.removeOnInvalid) removeKey(key)
    return fallback
  }

  return parsed
}
