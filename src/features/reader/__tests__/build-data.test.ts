import { afterEach, describe, expect, it } from 'bun:test'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import type { RawWord } from '../lib/dictionary'
import {
  buildPreNormalizedGlosses,
  DEFAULT_JMDICT_SHA256,
  DEFAULT_JMDICT_URL,
  decompressJMdict,
  downloadJMdict,
  normalizeExpectedSha256,
  normalizeGlossTrimmed,
  readBoundedResponseBody,
  validateJMdictUrl,
  verifySha256,
} from '../../../../scripts/reader/build-data.mjs'

const tempDirs: string[] = []

function makeTempDir() {
  const dir = mkdtempSync(join(tmpdir(), 'jmdict-build-data-test-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('JMdict download security checks', () => {
  it('defaults to an HTTPS URL and a valid 64-char SHA-256 digest', () => {
    expect(validateJMdictUrl(DEFAULT_JMDICT_URL).protocol).toBe('https:')
    expect(normalizeExpectedSha256(DEFAULT_JMDICT_SHA256)).toMatch(/^[0-9a-f]{64}$/)
  })

  it('rejects non-HTTPS URLs before making any network request', async () => {
    const dir = makeTempDir()
    const destPath = join(dir, 'JMdict_e.gz')
    let called = false
    const fakeFetch = async () => {
      called = true
      return new Response('ok')
    }

    for (const badUrl of [
      'http://ftp.edrdg.org/pub/Nihongo/JMdict_e.gz',
      'ftp://ftp.edrdg.org/pub/Nihongo/JMdict_e.gz',
      'file:///etc/passwd',
      'not-a-url',
      '',
    ]) {
      await expect(
        downloadJMdict({
          url: badUrl,
          expectedSha256: DEFAULT_JMDICT_SHA256,
          destPath,
          fetchImpl: fakeFetch,
        }),
      ).rejects.toThrow()
    }
    expect(called).toBe(false)
    expect(existsSync(destPath)).toBe(false)
  })

  it('rejects HTTPS-to-HTTP redirect downgrades', async () => {
    const dir = makeTempDir()
    const destPath = join(dir, 'JMdict_e.gz')
    let calls = 0
    const fakeFetch = async () => {
      calls++
      return new Response(null, {
        status: 302,
        headers: { location: 'http://ftp.edrdg.org/pub/Nihongo/JMdict_e.gz' },
      })
    }

    await expect(
      downloadJMdict({
        url: 'https://www.edrdg.org/pub/Nihongo/JMdict_e.gz',
        expectedSha256: DEFAULT_JMDICT_SHA256,
        destPath,
        fetchImpl: fakeFetch,
      }),
    ).rejects.toThrow(/https:/)
    expect(calls).toBe(1)
    expect(existsSync(destPath)).toBe(false)
  })

  it('rejects missing or malformed expected SHA-256 before fetching', async () => {
    const dir = makeTempDir()
    const destPath = join(dir, 'JMdict_e.gz')
    let called = false
    const fakeFetch = async () => {
      called = true
      return new Response('ok')
    }

    for (const badDigest of ['', 'not-hex', 'abc123', 'g'.repeat(64)]) {
      await expect(
        downloadJMdict({
          url: 'https://www.edrdg.org/pub/Nihongo/JMdict_e.gz',
          expectedSha256: badDigest,
          destPath,
          fetchImpl: fakeFetch,
        }),
      ).rejects.toThrow(/SHA-256/)
    }
    expect(called).toBe(false)
  })

  it('fails closed on SHA-256 mismatch and preserves any existing local file', async () => {
    const dir = makeTempDir()
    const destPath = join(dir, 'JMdict_e.gz')
    const existing = Buffer.from('existing-valid-jmdict')
    writeFileSync(destPath, existing)

    const tampered = gzipSync('<JMdict><entry><sense><gloss>TAMPERED</gloss></sense></entry></JMdict>')
    const expectedDigest = createHash('sha256').update('different-content').digest('hex')

    const fakeFetch = async (_input: string, init?: RequestInit) => {
      expect(init?.signal).toBeInstanceOf(AbortSignal)
      return new Response(tampered, { status: 200 })
    }

    await expect(
      downloadJMdict({
        url: 'https://www.edrdg.org/pub/Nihongo/JMdict_e.gz',
        expectedSha256: expectedDigest,
        destPath,
        fetchImpl: fakeFetch,
      }),
    ).rejects.toThrow(/SHA-256 mismatch/)

    expect(readFileSync(destPath)).toEqual(existing)
  })

  it('downloads and writes bytes when HTTPS, size, and SHA-256 all succeed', async () => {
    const dir = makeTempDir()
    const destPath = join(dir, 'nested', 'JMdict_e.gz')
    const payload = gzipSync('<JMdict></JMdict>')
    const expectedDigest = createHash('sha256').update(payload).digest('hex')

    let capturedSignal: AbortSignal | null | undefined
    const fakeFetch = async (_input: string, init?: RequestInit) => {
      capturedSignal = init?.signal
      return new Response(payload, {
        status: 200,
        headers: { 'content-length': String(payload.byteLength) },
      })
    }

    const result = await downloadJMdict({
      url: 'https://www.edrdg.org/pub/Nihongo/JMdict_e.gz',
      expectedSha256: expectedDigest.toUpperCase(),
      destPath,
      fetchImpl: fakeFetch,
    })

    expect(capturedSignal).toBeInstanceOf(AbortSignal)
    expect(result).toEqual({ bytes: payload.byteLength, sha256: expectedDigest })
    expect(readFileSync(destPath)).toEqual(payload)
  })

  it('rejects oversized compressed downloads via Content-Length and streaming cap', async () => {
    const headerRes = new Response(Buffer.alloc(16), {
      status: 200,
      headers: { 'content-length': '1024' },
    })
    await expect(readBoundedResponseBody(headerRes, 512)).rejects.toThrow(/exceeds maximum size/)

    const streamedRes = new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array(300))
          controller.enqueue(new Uint8Array(300))
          controller.close()
        },
      }),
      { status: 200 },
    )
    await expect(readBoundedResponseBody(streamedRes, 512)).rejects.toThrow(/exceeds maximum size/)
  })

  it('verifies matching SHA-256 digests and rejects mismatches', () => {
    const data = Buffer.from('hello jmdict')
    const digest = createHash('sha256').update(data).digest('hex')
    expect(verifySha256(data, digest)).toBe(digest)
    expect(() => verifySha256(data, '0'.repeat(64))).toThrow(/SHA-256 mismatch/)
  })

  it('rejects oversized gzip payloads via maxOutputLength and allows valid payloads', () => {
    const dir = makeTempDir()
    const bombPath = join(dir, 'bomb.gz')
    const validPath = join(dir, 'valid.gz')

    // Highly compressible 2 MiB payload (~2 KiB gzipped) exceeding a 64 KiB cap.
    writeFileSync(bombPath, gzipSync(Buffer.alloc(2 * 1024 * 1024, 0x41)))
    expect(() => decompressJMdict(bombPath, 64 * 1024)).toThrow()

    const xml = '<JMdict></JMdict>'
    writeFileSync(validPath, gzipSync(xml))
    expect(decompressJMdict(validPath, 64 * 1024)).toBe(xml)
  })
})

describe('pre-normalized gloss builder', () => {
  const referenceNormalizeGlossTrimmed = (g: string) =>
    g.toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/^\s*to\s+/, '').replace(/[^\p{L}\p{N}'-]+/gu, ' ').trim()

  it('normalizes English gloss strings identically to dictionary normalizeGloss rules', () => {
    const samples = [
      'to remember',
      '  TO   eat (food)  ',
      '(archaic) to run-fast, quickly!',
      "one's café (note)",
      '(only parenthetical)',
      '   ',
      'New Year / spring-time',
    ]
    for (const s of samples) {
      expect(normalizeGlossTrimmed(s)).toBe(referenceNormalizeGlossTrimmed(s))
    }
  })

  it('produces deterministic pre-normalized gloss arrays parallel to raw word tuples', () => {
    const rawWords: RawWord[] = [
      [['記憶'], ['きおく'], [[['noun'], ['(formal) Memory', 'to recall (something)'], []]], 1, 'N3'],
      [['食べる'], ['たべる'], [[['verb'], ['to eat', '(colloquial)'], []], [['verb'], ['to live on'], []]], 1, 'N5'],
    ]

    const first = buildPreNormalizedGlosses(rawWords)
    const second = buildPreNormalizedGlosses(rawWords)

    expect(first).toEqual([
      [['memory', 'recall']],
      [['eat', ''], ['live on']],
    ])
    expect(JSON.stringify(first)).toBe(JSON.stringify(second))
  })
})
