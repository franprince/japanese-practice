import * as fflate from 'fflate'
import type { IpadicFeatures, Tokenizer as KuromojiTokenizer } from 'kuromoji'
import Tokenizer from 'kuromoji/src/Tokenizer'
import DictionaryLoader from 'kuromoji/src/loader/DictionaryLoader'

const GZIP_MAGIC_0 = 0x1f
const GZIP_MAGIC_1 = 0x8b

export interface DictionaryLoaderOptions {
  fetchImpl?: typeof fetch
  decompressionStreamCtor?: typeof DecompressionStream | undefined
  gunzipFallback?: (data: Uint8Array) => Uint8Array
}

function normalizeUrl(url: string): string {
  // Node/Bun's built-in path.join collapses "http://" into "http:/" inside DictionaryLoader.
  return url.replace(/^(https?:)\/(?!\/)/i, '$1//')
}

function toExactArrayBuffer(view: Uint8Array): ArrayBuffer {
  if (
    view.buffer instanceof ArrayBuffer &&
    view.byteOffset === 0 &&
    view.byteLength === view.buffer.byteLength
  ) {
    return view.buffer
  }
  const copy = new Uint8Array(view.byteLength)
  copy.set(view)
  return copy.buffer
}

function concatChunks(chunks: Uint8Array[], totalLength: number): ArrayBuffer {
  if (chunks.length === 1) {
    return toExactArrayBuffer(chunks[0]!)
  }
  const out = new Uint8Array(totalLength)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.byteLength
  }
  return out.buffer
}

function hasGzipMagic(chunks: Uint8Array[]): boolean {
  let byte0: number | undefined
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.byteLength; i++) {
      if (byte0 === undefined) {
        byte0 = chunk[i]
      } else {
        return byte0 === GZIP_MAGIC_0 && chunk[i] === GZIP_MAGIC_1
      }
    }
  }
  return false
}

async function decompressResponse(
  response: Response,
  decompressionStreamCtor: typeof DecompressionStream | undefined,
  gunzipFallback: (data: Uint8Array) => Uint8Array,
): Promise<ArrayBuffer> {
  if (response.body && typeof decompressionStreamCtor === 'function') {
    const reader = response.body.getReader()
    const prefixChunks: Uint8Array[] = []
    let prefixBytes = 0
    let done = false

    while (prefixBytes < 2) {
      const next = await reader.read()
      if (next.done) {
        done = true
        break
      }
      if (next.value && next.value.byteLength > 0) {
        prefixChunks.push(next.value)
        prefixBytes += next.value.byteLength
      }
    }

    if (!hasGzipMagic(prefixChunks)) {
      const allChunks = [...prefixChunks]
      let totalBytes = prefixBytes
      while (!done) {
        const next = await reader.read()
        if (next.done) break
        if (next.value && next.value.byteLength > 0) {
          allChunks.push(next.value)
          totalBytes += next.value.byteLength
        }
      }
      return concatChunks(allChunks, totalBytes)
    }

    let prefixIndex = 0
    const rawStream = new ReadableStream<Uint8Array<ArrayBuffer>>({
      async pull(controller) {
        if (prefixIndex < prefixChunks.length) {
          const chunk = prefixChunks[prefixIndex++]!
          controller.enqueue(chunk as Uint8Array<ArrayBuffer>)
          return
        }
        if (done) {
          controller.close()
          return
        }
        const next = await reader.read()
        if (next.done) {
          done = true
          controller.close()
          return
        }
        if (next.value && next.value.byteLength > 0) {
          controller.enqueue(next.value as Uint8Array<ArrayBuffer>)
        }
      },
      cancel(reason) {
        return reader.cancel(reason)
      },
    })

    const decompressedStream = rawStream.pipeThrough(new decompressionStreamCtor('gzip'))
    return new Response(decompressedStream).arrayBuffer()
  }

  const rawBuffer = await response.arrayBuffer()
  const bytes = new Uint8Array(rawBuffer)
  if (bytes.byteLength < 2 || bytes[0] !== GZIP_MAGIC_0 || bytes[1] !== GZIP_MAGIC_1) {
    return rawBuffer
  }

  if (typeof decompressionStreamCtor === 'function') {
    const stream = new Blob([bytes]).stream().pipeThrough(new decompressionStreamCtor('gzip'))
    return new Response(stream).arrayBuffer()
  }

  return toExactArrayBuffer(gunzipFallback(bytes))
}

async function fetchDictionaryFile(
  rawUrl: string,
  fetchImpl: typeof fetch,
  decompressionStreamCtor: typeof DecompressionStream | undefined,
  gunzipFallback: (data: Uint8Array) => Uint8Array,
): Promise<ArrayBuffer> {
  const url = normalizeUrl(rawUrl)
  const response = await fetchImpl(url)
  if (!response.ok) {
    const filename = url.split('/').pop() || url
    throw new Error(`Failed to fetch dictionary ${filename}: HTTP ${response.status} ${response.statusText}`.trim())
  }
  return decompressResponse(response, decompressionStreamCtor, gunzipFallback)
}

export function buildBrowserTokenizer(
  dicPath: string,
  options: DictionaryLoaderOptions = {},
): Promise<KuromojiTokenizer<IpadicFeatures>> {
  const fetchImpl = options.fetchImpl ?? fetch
  const decompressionStreamCtor =
    'decompressionStreamCtor' in options
      ? options.decompressionStreamCtor
      : typeof DecompressionStream === 'function'
        ? DecompressionStream
        : undefined
  const gunzipFallback = options.gunzipFallback ?? fflate.gunzipSync

  return new Promise<KuromojiTokenizer<IpadicFeatures>>((resolve, reject) => {
    let finished = false
    const finish = (err: unknown, build?: () => KuromojiTokenizer<IpadicFeatures>) => {
      if (finished) return
      finished = true
      if (err || !build) {
        reject(err)
        return
      }
      try {
        resolve(build())
      } catch (buildErr) {
        reject(buildErr)
      }
    }
    const loader = new DictionaryLoader(dicPath)
    // DictionaryLoader.prototype.load detaches this.loadArrayBuffer, so avoid relying on `this`.
    loader.loadArrayBuffer = (url, callback) => {
      // kuromoji parses the buffer inside the callback; a throw there (e.g. a misaligned typed array)
      // would otherwise become an unhandled rejection and leave the build pending forever.
      fetchDictionaryFile(url, fetchImpl, decompressionStreamCtor, gunzipFallback)
        .then(
          (buffer) => callback(null, buffer),
          (err) => callback(err),
        )
        .catch((err) => finish(err))
    }
    loader.load((err, dic) => finish(err, () => new Tokenizer(dic)))
  })
}
