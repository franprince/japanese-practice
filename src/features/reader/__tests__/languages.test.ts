import { afterEach, describe, expect, it } from 'bun:test'
import {
  detectLanguages,
  FALLBACK_LANGUAGES,
  filterIndexedLanguages,
  filterLanguages,
  googleCode,
  hasCachedLanguages,
  indexLanguages,
  nativeName,
  pickLanguage,
  readCachedLanguages,
  resetLanguageCacheForTests,
  toTag,
} from '../lib/languages'
import { vi } from './vi'

const deepl = new Set(FALLBACK_LANGUAGES.map((l) => l.code))
const withLatam = new Set([...deepl, 'ES-419', 'HE'])

describe('pickLanguage', () => {
  it("uses the country's language", () => {
    expect(pickLanguage('BR', ['en-US'], deepl)).toBe('PT-BR')
    expect(pickLanguage('DE', [], deepl)).toBe('DE')
    expect(pickLanguage('ua', [], deepl)).toBe('UK')
  })
  it('prefers the Latin American variant when DeepL offers it', () => {
    expect(pickLanguage('AR', ['es-AR'], deepl)).toBe('ES')
    expect(pickLanguage('AR', ['es-AR'], withLatam)).toBe('ES-419')
    expect(pickLanguage('MX', ['es-ES'], withLatam)).toBe('ES-419')
  })
  it("follows the browser among a multilingual country's languages", () => {
    expect(pickLanguage('CH', ['fr-CH', 'de'], deepl)).toBe('FR')
    expect(pickLanguage('CH', ['en-US'], deepl)).toBe('DE')
    expect(pickLanguage('CA', ['fr-CA'], deepl)).toBe('FR')
    expect(pickLanguage('BE', [], deepl)).toBe('NL')
  })
  it("skips languages DeepL doesn't offer", () => {
    expect(pickLanguage('IL', ['he'], deepl)).toBe('EN-US')
    expect(pickLanguage('IL', ['he'], withLatam)).toBe('HE')
  })
  it('falls back to the browser language, then English, never Japanese', () => {
    expect(pickLanguage(undefined, ['it-IT', 'en'], deepl)).toBe('IT')
    expect(pickLanguage('JP', ['ja-JP', 'ko'], deepl)).toBe('KO')
    expect(pickLanguage('JP', ['ja-JP'], deepl)).toBe('EN-US')
    expect(pickLanguage('XX', [], deepl)).toBe('EN-US')
    expect(pickLanguage(undefined, ['en-GB'], deepl)).toBe('EN-GB')
    expect(pickLanguage(undefined, ['zh-TW'], deepl)).toBe('ZH-HANT')
  })
})

describe('language names and codes', () => {
  it('names languages in their own language', () => {
    expect(nativeName('ES')).toBe('Español')
    expect(nativeName('DE')).toBe('Deutsch')
    expect(nativeName('PT-BR')).toBe('Português (Brasil)')
  })
  it('converts DeepL codes to BCP 47 and MyMemory codes', () => {
    expect(toTag('ZH-HANS')).toBe('zh-Hans')
    expect(toTag('ES-419')).toBe('es-419')
    expect(googleCode('ZH-HANT')).toBe('zh-TW')
    expect(googleCode('EN-US')).toBe('en')
    expect(googleCode('PT-BR')).toBe('pt-BR')
    expect(googleCode('NB')).toBe('no')
  })
  it('finds languages by English name, own name or code, ignoring accents', () => {
    expect(filterLanguages('ger', FALLBACK_LANGUAGES)[0]!.code).toBe('DE')
    expect(filterLanguages('deu', FALLBACK_LANGUAGES)[0]!.code).toBe('DE')
    expect(filterLanguages('espanol', FALLBACK_LANGUAGES)[0]!.code).toBe('ES')
    expect(filterLanguages('port', FALLBACK_LANGUAGES).map((l) => l.code)).toEqual(['PT-BR', 'PT-PT'])
    expect(filterLanguages('', FALLBACK_LANGUAGES)).toEqual([])
    expect(filterLanguages('zzz', FALLBACK_LANGUAGES)).toEqual([])
  })
  it('caches nativeName lookups and fallback codes until resetLanguageCacheForTests()', () => {
    resetLanguageCacheForTests()
    const OriginalDisplayNames = Intl.DisplayNames
    let allocations = 0
    Reflect.set(
      Intl,
      'DisplayNames',
      new Proxy(OriginalDisplayNames, {
        construct(target, args, newTarget) {
          allocations += 1
          return Reflect.construct(target, args, newTarget)
        },
      }),
    )
    try {
      expect(nativeName('ES')).toBe('Español')
      expect(nativeName('ES')).toBe('Español')
      expect(nativeName('ES')).toBe('Español')
      expect(allocations).toBe(1)

      // Invalid/unknown language codes fall back to the raw code and are also cached.
      expect(nativeName('???')).toBe('???')
      expect(nativeName('???')).toBe('???')
      expect(allocations).toBe(2)

      resetLanguageCacheForTests()
      expect(nativeName('ES')).toBe('Español')
      expect(allocations).toBe(3)
    } finally {
      Reflect.set(Intl, 'DisplayNames', OriginalDisplayNames)
      resetLanguageCacheForTests()
    }
  })
  it('matches filterLanguages results when using pre-indexed filterIndexedLanguages', () => {
    const indexed = indexLanguages(FALLBACK_LANGUAGES)
    const queries = ['', '   ', 'es', 'espanol', 'ger', 'deu', 'port', 'a', 'chinese', 'bokmal', 'zzz']
    for (const q of queries) {
      expect(filterIndexedLanguages(q, indexed)).toEqual(filterLanguages(q, FALLBACK_LANGUAGES))
      expect(filterIndexedLanguages(q, indexed, 3)).toEqual(filterLanguages(q, FALLBACK_LANGUAGES, 3))
    }
  })
})

describe('detectLanguages', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    resetLanguageCacheForTests()
    localStorage.clear()
  })

  it('exposes translationConfigured from /api/reader/languages', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: string) => {
      if (input.includes('api/reader/locale')) return Response.json({ country: 'US' })
      return Response.json({ configured: false, languages: FALLBACK_LANGUAGES })
    }))

    const result = await detectLanguages()
    expect(result.translationConfigured).toBe(false)
    expect(result.detected).toBe('EN-US')
    expect(result.languages.length).toBeGreaterThan(0)
  })

  it('reuses cached /api/reader/languages and /api/reader/locale responses across calls and reloads', async () => {
    const fetch = vi.fn(async (input: string) => {
      if (input.includes('api/reader/locale')) return Response.json({ country: 'BR' })
      return Response.json({ configured: true, languages: FALLBACK_LANGUAGES })
    })
    vi.stubGlobal('fetch', fetch)

    const first = await detectLanguages()
    expect(first.detected).toBe('PT-BR')
    expect(first.translationConfigured).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(2)

    // Repeat call within the same session triggers zero network requests and reuses the same object reference.
    const second = await detectLanguages()
    expect(second).toBe(first)
    expect(fetch).toHaveBeenCalledTimes(2)

    // Synchronous snapshot is available from memory / sessionStorage with the exact same reference.
    expect(readCachedLanguages()).toBe(first)

    // Simulate a fresh page load (empty module memory, populated sessionStorage).
    const freshMod = await import(`../lib/languages.ts?reload=${Date.now()}`)
    const third = await freshMod.detectLanguages()
    expect(third).toEqual(first)
    expect(freshMod.readCachedLanguages()).toBe(third)
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('reports whether cached languages and locale satisfy choice.mode via hasCachedLanguages', async () => {
    expect(hasCachedLanguages({ skipLocale: false })).toBe(false)
    expect(hasCachedLanguages({ skipLocale: true })).toBe(false)

    vi.stubGlobal('fetch', vi.fn(async (input: string) => {
      if (input.includes('api/reader/locale')) return Response.json({ country: 'DE' })
      return Response.json({ configured: true, languages: FALLBACK_LANGUAGES })
    }))

    // Fetch only languages (as in 'en' / 'custom' mode).
    const withoutLocale = await detectLanguages({ skipLocale: true })
    expect(hasCachedLanguages({ skipLocale: true })).toBe(true)
    expect(hasCachedLanguages({ skipLocale: false })).toBe(false)

    // Switching to 'auto' fetches locale and updates the cached DetectedLanguages reference.
    const withLocale = await detectLanguages({ skipLocale: false })
    expect(hasCachedLanguages({ skipLocale: false })).toBe(true)
    expect(withLocale.detected).toBe('DE')
    expect(withLocale).not.toBe(withoutLocale)
    expect(await detectLanguages({ skipLocale: false })).toBe(withLocale)
  })

  it('skips /api/reader/locale when reader-translateTo in localStorage stores en or custom', async () => {
    for (const saved of [{ mode: 'en' }, { mode: 'custom', lang: 'DE' }]) {
      resetLanguageCacheForTests()
      localStorage.setItem('reader-translateTo', JSON.stringify(saved))

      const urls: string[] = []
      vi.stubGlobal('fetch', vi.fn(async (input: string) => {
        urls.push(input)
        return Response.json({ configured: true, languages: FALLBACK_LANGUAGES })
      }))

      const result = await detectLanguages()
      expect(result.translationConfigured).toBe(true)
      expect(urls).toEqual(['/api/reader/languages'])
      expect(urls.some((u) => u.includes('api/reader/locale'))).toBe(false)
    }
  })

  it('deduplicates concurrent detectLanguages() calls', async () => {
    const fetch = vi.fn(async (input: string) => {
      await Promise.resolve()
      if (input.includes('api/reader/locale')) return Response.json({ country: 'DE' })
      return Response.json({ configured: true, languages: FALLBACK_LANGUAGES })
    })
    vi.stubGlobal('fetch', fetch)

    const [a, b] = await Promise.all([detectLanguages(), detectLanguages()])
    expect(a).toEqual(b)
    expect(a.detected).toBe('DE')
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})
