import { afterEach, describe, expect, it } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { TransformStream as WebTransformStream } from 'node:stream/web'
import { createGunzip, gunzipSync } from 'node:zlib'
import * as fflate from 'fflate'
import kuromoji, { type IpadicFeatures, type Tokenizer } from 'kuromoji'
import { buildBrowserTokenizer } from '../lib/dictionary-loader'
import { vi } from './vi'

function createTrackedDecompressionStream() {
  let calls = 0
  const NativeCtor = typeof DecompressionStream === 'function' ? DecompressionStream : undefined

  class TrackedDecompressionStream {
    readonly readable: ReadableStream<Uint8Array>
    readonly writable: WritableStream<BufferSource>

    constructor(format: CompressionFormat) {
      calls++
      if (NativeCtor) {
        const inner = new NativeCtor(format)
        this.readable = inner.readable
        this.writable = inner.writable
        return
      }
      if (format !== 'gzip') {
        throw new Error(`Unsupported compression format: ${format}`)
      }
      const gunzip = createGunzip()
      const transform = new WebTransformStream<BufferSource, Uint8Array>({
        start(controller) {
          gunzip.on('data', (chunk: Buffer) => controller.enqueue(new Uint8Array(chunk)))
          gunzip.on('error', (err) => controller.error(err))
        },
        transform(chunk) {
          return new Promise<void>((resolve, reject) => {
            const view = ArrayBuffer.isView(chunk)
              ? new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength)
              : new Uint8Array(chunk)
            gunzip.write(view, (err) => (err ? reject(err) : resolve()))
          })
        },
        flush() {
          return new Promise<void>((resolve, reject) => {
            gunzip.once('end', () => resolve())
            gunzip.once('error', reject)
            gunzip.end()
          })
        },
      })
      this.readable = transform.readable as unknown as ReadableStream<Uint8Array>
      this.writable = transform.writable as unknown as WritableStream<BufferSource>
    }
  }

  return {
    Ctor: TrackedDecompressionStream as unknown as typeof DecompressionStream,
    getCalls: () => calls,
    reset: () => {
      calls = 0
    },
  }
}

function makeChunkedResponse(chunks: Uint8Array[]): Response {
  let index = 0
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (index < chunks.length) {
        controller.enqueue(chunks[index++]!)
      } else {
        controller.close()
      }
    },
  })
  return new Response(stream, { status: 200 })
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const DICT_DIR = 'public/reader/dict/'
const DICT_URL = 'http://localhost/reader/dict/'
const SAMPLES = [
  '私は昨日、図書館で日本語の本を読んでいました。',
  '明日は雨が降るでしょう。',
  'ファンタジーのパーティーに行く。',
]

const fileOf = (input: string | URL | Request) => String(input).split('/').pop()!

let baseline: Promise<Tokenizer<IpadicFeatures>> | undefined
const getBaseline = () =>
  (baseline ??= new Promise<Tokenizer<IpadicFeatures>>((resolve, reject) =>
    kuromoji.builder({ dicPath: DICT_DIR }).build((err, t) => (err ? reject(err) : resolve(t))),
  ))

async function expectSameTokens(tokenizer: Tokenizer<IpadicFeatures>) {
  const expected = await getBaseline()
  for (const sentence of SAMPLES) {
    expect(tokenizer.tokenize(sentence)).toEqual(expected.tokenize(sentence))
  }
}

describe('dictionary-loader', () => {
  it('rejects instead of hanging when kuromoji throws while parsing a fetched file', async () => {
    const fetchImpl = (async () => new Response(new Uint8Array([0x3c, 0x68, 0x74]), { status: 200 })) as unknown as typeof fetch
    const outcome = await Promise.race([
      buildBrowserTokenizer(DICT_URL, {
        fetchImpl,
        decompressionStreamCtor: createTrackedDecompressionStream().Ctor,
      }).then(
        () => 'resolved',
        () => 'rejected',
      ),
      new Promise<string>((resolve) => setTimeout(() => resolve('pending'), 1_000)),
    ])

    expect(outcome).toBe('rejected')
  })

  describe.skipIf(!existsSync(`${DICT_DIR}base.dat.gz`))('with the IPADIC files', () => {
    const serveFile = (transform: (file: string, bytes: Uint8Array<ArrayBuffer>) => Response = (_, bytes) => new Response(bytes, { status: 200 })) =>
      vi.fn(async (input: string | URL | Request) => {
        const file = fileOf(input)
        return transform(file, new Uint8Array(readFileSync(`${DICT_DIR}${file}`)))
      })

    it('inflates every file with native DecompressionStream, never calls fflate, and matches kuromoji.builder', async () => {
      const tracked = createTrackedDecompressionStream()
      const gunzipSpy = vi.fn((data: Uint8Array) => fflate.gunzipSync(data))
      const fflateSpy = vi.spyOn(fflate, 'gunzipSync')
      const fetchImpl = serveFile()

      const tokenizer = await buildBrowserTokenizer(DICT_URL, {
        fetchImpl: fetchImpl as unknown as typeof fetch,
        decompressionStreamCtor: tracked.Ctor,
        gunzipFallback: gunzipSpy,
      })

      expect(fetchImpl).toHaveBeenCalledTimes(12)
      expect(tracked.getCalls()).toBe(12)
      expect(gunzipSpy).not.toHaveBeenCalled()
      expect(fflateSpy).not.toHaveBeenCalled()
      await expectSameTokens(tokenizer)
    }, 30_000)

    it('falls back to gunzipFallback only when DecompressionStream is unavailable', async () => {
      const gunzipSpy = vi.fn((data: Uint8Array) => fflate.gunzipSync(data))

      const tokenizer = await buildBrowserTokenizer(DICT_URL, {
        fetchImpl: serveFile() as unknown as typeof fetch,
        decompressionStreamCtor: undefined,
        gunzipFallback: gunzipSpy,
      })

      expect(gunzipSpy).toHaveBeenCalledTimes(12)
      await expectSameTokens(tokenizer)
    }, 30_000)

    it('passes already-inflated bodies through and handles gzip magic split across chunks', async () => {
      const tracked = createTrackedDecompressionStream()
      const gunzipSpy = vi.fn((data: Uint8Array) => fflate.gunzipSync(data))
      let gzipped = 0
      const fetchImpl = serveFile((file, bytes) => {
        // Alternate: some files arrive inflated (as with Content-Encoding: gzip), the rest as gzip.
        const inflate = file.startsWith('unk')
        if (!inflate) gzipped++
        const body = inflate ? new Uint8Array(gunzipSync(bytes)) : bytes
        return makeChunkedResponse([body.slice(0, 1), body.slice(1)])
      })

      const tokenizer = await buildBrowserTokenizer(DICT_URL, {
        fetchImpl: fetchImpl as unknown as typeof fetch,
        decompressionStreamCtor: tracked.Ctor,
        gunzipFallback: gunzipSpy,
      })

      expect(gzipped).toBe(6)
      expect(tracked.getCalls()).toBe(gzipped)
      expect(gunzipSpy).not.toHaveBeenCalled()
      await expectSameTokens(tokenizer)
    }, 30_000)

    it('keeps streaming when fetch yields an empty chunk mid-body', async () => {
      const tracked = createTrackedDecompressionStream()
      const fetchImpl = serveFile((_, bytes) => makeChunkedResponse([bytes.slice(0, 2), new Uint8Array(0), bytes.slice(2)]))

      const outcome = await Promise.race([
        buildBrowserTokenizer(DICT_URL, {
          fetchImpl: fetchImpl as unknown as typeof fetch,
          decompressionStreamCtor: tracked.Ctor,
        }),
        new Promise<'stalled'>((resolve) => setTimeout(() => resolve('stalled'), 10_000)),
      ])

      expect(outcome).not.toBe('stalled')
      expect(tracked.getCalls()).toBe(12)
      await expectSameTokens(outcome as Tokenizer<IpadicFeatures>)
    }, 30_000)

    it('rejects when a dictionary file cannot be fetched', async () => {
      const fetchImpl = serveFile((file, bytes) =>
        file === 'cc.dat.gz' ? new Response('missing', { status: 404 }) : new Response(bytes, { status: 200 }),
      )

      await expect(
        buildBrowserTokenizer(DICT_URL, {
          fetchImpl: fetchImpl as unknown as typeof fetch,
          decompressionStreamCtor: createTrackedDecompressionStream().Ctor,
        }),
      ).rejects.toThrow('cc.dat.gz')
    }, 30_000)
  })
})
