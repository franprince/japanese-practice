export type Mode = 'auto' | 'japanese' | 'romaji' | 'english'

export const VALID_MODES: readonly Mode[] = ['auto', 'japanese', 'romaji', 'english']

export const URL_SYNC_DEBOUNCE_MS = 400
export const MAX_URL_QUERY_BYTES = 6000

const textEncoder = new TextEncoder()

export function parseMode(value: string | null | undefined): Mode {
  return VALID_MODES.includes(value as Mode) ? (value as Mode) : 'auto'
}

/** Study-bridge context carried alongside the query: the open kanji and the practice page it came from. */
export interface ReaderUrlContext {
  kanji?: string
  from?: string
}

export function buildReaderUrl(
  pathname: string,
  input: string,
  mode: Mode,
  maxQueryBytes = MAX_URL_QUERY_BYTES,
  context: ReaderUrlContext = {},
): string {
  const params = new URLSearchParams()
  if (input) params.set('q', input)
  if (mode !== 'auto') params.set('m', mode)
  if (context.kanji) params.set('kanji', context.kanji)
  if (context.from) params.set('from', context.from)
  const qs = params.toString()
  if (qs && textEncoder.encode(qs).byteLength > maxQueryBytes) {
    params.delete('q')
    const fallbackQs = params.toString()
    return fallbackQs ? `${pathname}?${fallbackQs}` : pathname
  }
  return qs ? `${pathname}?${qs}` : pathname
}

export interface DebouncedUrlSyncOptions {
  delayMs?: number
  maxQueryBytes?: number
  getLocation?: () => Pick<Location, 'pathname' | 'search'>
  replaceState?: (url: string) => void
}

export interface DebouncedUrlSync {
  schedule: (input: string, mode: Mode, context?: ReaderUrlContext) => void
  cancel: () => void
  flush: () => void
}

export function createDebouncedUrlSync(options?: DebouncedUrlSyncOptions): DebouncedUrlSync {
  const delayMs = options?.delayMs ?? URL_SYNC_DEBOUNCE_MS
  const maxQueryBytes = options?.maxQueryBytes ?? MAX_URL_QUERY_BYTES
  const getLocation = options?.getLocation ?? (() => window.location)
  const replaceState = options?.replaceState ?? ((url: string) => window.history.replaceState(null, '', url))

  let timer: ReturnType<typeof setTimeout> | undefined
  let pending: { input: string; mode: Mode; context?: ReaderUrlContext } | undefined

  const apply = (input: string, mode: Mode, context?: ReaderUrlContext) => {
    if (!options?.getLocation && typeof window === 'undefined') return
    try {
      const loc = getLocation()
      const nextUrl = buildReaderUrl(loc.pathname, input, mode, maxQueryBytes, context)
      const currentUrl = `${loc.pathname}${loc.search}`
      if (nextUrl === currentUrl) return
      replaceState(nextUrl)
    } catch {
      /* ignore browser history API errors (e.g. Safari SecurityError rate-limiting) */
    }
  }

  const cancel = () => {
    if (timer !== undefined) {
      clearTimeout(timer)
      timer = undefined
    }
    pending = undefined
  }

  const flush = () => {
    if (timer !== undefined) {
      clearTimeout(timer)
      timer = undefined
    }
    const next = pending
    pending = undefined
    if (next) apply(next.input, next.mode, next.context)
  }

  const schedule = (input: string, mode: Mode, context?: ReaderUrlContext) => {
    if (timer !== undefined) {
      clearTimeout(timer)
    }
    pending = { input, mode, context }
    timer = setTimeout(() => {
      timer = undefined
      const next = pending
      pending = undefined
      if (next) apply(next.input, next.mode, next.context)
    }, delayMs)
  }

  return { schedule, cancel, flush }
}
