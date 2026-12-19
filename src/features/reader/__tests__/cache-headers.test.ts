import { describe, expect, it } from 'bun:test'
import nextConfig from '../../../../next.config.mjs'

const DICT_SOURCE = '/reader/dict/:file(.*\\.dat\\.gz)'
const DATA_SOURCE = '/reader/data/:file(.*\\.json)'

const DICT_FILES = [
  'base.dat.gz',
  'cc.dat.gz',
  'check.dat.gz',
  'tid.dat.gz',
  'tid_map.dat.gz',
  'tid_pos.dat.gz',
  'unk.dat.gz',
  'unk_char.dat.gz',
  'unk_compat.dat.gz',
  'unk_invoke.dat.gz',
  'unk_map.dat.gz',
  'unk_pos.dat.gz',
]

const DATA_FILES = [
  'words-common.json',
  'words-rest.json',
  'gloss-common.json',
  'gloss-rest.json',
  'kanji.json',
  'strokes.json',
  'meta.json',
]

/** Compile a Next.js `:param(pattern)` header source into a full-path RegExp. */
function compileSource(source: string): RegExp {
  const regexBody = source.replace(/:[A-Za-z0-9_]+\((.+)\)/g, '($1)')
  return new RegExp(`^${regexBody}$`)
}

describe('next.config.mjs Cache-Control header rules', () => {
  it('defines bounded Cache-Control headers for static reader dict and data assets', async () => {
    expect(typeof nextConfig.headers).toBe('function')
    const rules = await nextConfig.headers!()

    const dictRule = rules.find((rule) => rule.source === DICT_SOURCE)
    expect(dictRule).toBeDefined()
    expect(dictRule?.headers).toContainEqual({
      key: 'Cache-Control',
      value: 'public, max-age=604800, stale-while-revalidate=2592000',
    })

    const dataRule = rules.find((rule) => rule.source === DATA_SOURCE)
    expect(dataRule).toBeDefined()
    expect(dataRule?.headers).toContainEqual({
      key: 'Cache-Control',
      value: 'public, max-age=86400, stale-while-revalidate=604800',
    })
  })

  it('preserves existing wordset and kanji Cache-Control rules', async () => {
    const rules = await nextConfig.headers!()

    expect(rules).toContainEqual({
      source: '/wordsets/:asset((?:en|es)(?:-mobile)?-[a-f0-9]{64}\\.json)',
      headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
    })
    expect(rules).toContainEqual({
      source: '/wordsets/manifest.json',
      headers: [{ key: 'Cache-Control', value: 'no-cache' }],
    })
    expect(rules).toContainEqual({
      source: '/kanji-n:level([1-5]).json',
      headers: [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' }],
    })
  })

  it('matches all static reader assets and excludes dynamic /api/reader/* routes', async () => {
    const rules = await nextConfig.headers!()
    const dictRule = rules.find((rule) => rule.source === DICT_SOURCE)
    const dataRule = rules.find((rule) => rule.source === DATA_SOURCE)

    expect(dictRule).toBeDefined()
    expect(dataRule).toBeDefined()

    const dictMatcher = compileSource(dictRule!.source)
    const dataMatcher = compileSource(dataRule!.source)

    for (const file of DICT_FILES) {
      const pathname = `/reader/dict/${file}`
      expect(dictMatcher.test(pathname)).toBe(true)
      expect(dataMatcher.test(pathname)).toBe(false)
    }

    for (const file of DATA_FILES) {
      const pathname = `/reader/data/${file}`
      expect(dataMatcher.test(pathname)).toBe(true)
      expect(dictMatcher.test(pathname)).toBe(false)
    }

    for (const apiPath of [
      '/api/reader/languages',
      '/api/reader/locale',
      '/api/reader/translate',
      '/api/reader/spotify',
      '/reader/dict/base.json',
      '/reader/data/notes.txt',
    ]) {
      expect(dictMatcher.test(apiPath)).toBe(false)
      expect(dataMatcher.test(apiPath)).toBe(false)
    }
  })
})
