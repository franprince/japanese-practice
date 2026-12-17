import type { IpadicFeatures } from 'kuromoji'
import type { Phrase } from './convert'
import { getImeCommonWords } from './dictionary'
import type { CommonWordTuple } from './lexicon'

// kuromoji runs in a worker: building its dictionary takes a moment and
// would otherwise block typing. The worker also converts kana to kanji for the input method.
type Reply = { id: number; tokens?: IpadicFeatures[]; phrases?: Phrase[]; error?: string }
type PendingRequest = {
  resolve: (reply: Reply) => void
  reject: (e: Error) => void
  timer: ReturnType<typeof setTimeout>
}

const DEFAULT_TIMEOUT_MS = 30_000
let requestTimeoutMs = DEFAULT_TIMEOUT_MS
let worker: Worker | undefined
let lexiconSent = false
let nextId = 0
const pending = new Map<number, PendingRequest>()

function failWorker(reason: Error) {
  const broken = worker
  worker = undefined
  lexiconSent = false
  try {
    broken?.terminate()
  } catch {
    /* worker already terminated */
  }
  const entries = [...pending.values()]
  pending.clear()
  for (const entry of entries) {
    clearTimeout(entry.timer)
    entry.reject(reason)
  }
}

/** Overrides the worker request timeout (for tests). Pass undefined to restore default. */
export function setTokenizerTimeoutForTests(ms?: number) {
  requestTimeoutMs = ms ?? DEFAULT_TIMEOUT_MS
}

/** Terminates and clears the cached worker (for tests). */
export function resetTokenizerForTests() {
  failWorker(new Error('Text analyzer worker reset'))
}

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./tokenizer.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<Reply>) => {
      const p = pending.get(e.data.id)
      if (!p) return
      pending.delete(e.data.id)
      clearTimeout(p.timer)
      if (e.data.error) p.reject(new Error(e.data.error))
      else p.resolve(e.data)
    }
    worker.onerror = (e: ErrorEvent) => {
      e.preventDefault?.()
      failWorker(new Error(e.message || 'Text analyzer worker failed'))
    }
    worker.onmessageerror = () => {
      failWorker(new Error('Text analyzer worker returned an unreadable response'))
    }
  }
  return worker
}

function send(
  message: { text?: string; convert?: string; lexicon?: boolean; commonWords?: CommonWordTuple[] },
  target?: Worker,
): Promise<Reply> {
  const id = nextId++
  const dicPath = new URL('/reader/dict/', location.href).href
  return new Promise((resolve, reject) => {
    let instance: Worker
    try {
      instance = target ?? getWorker()
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)))
      return
    }
    const timer = setTimeout(() => {
      failWorker(new Error('Text analyzer timed out'))
    }, requestTimeoutMs)
    pending.set(id, { resolve, reject, timer })
    try {
      instance.postMessage({ id, dicPath, ...message })
    } catch (err) {
      failWorker(err instanceof Error ? err : new Error(String(err)))
    }
  })
}

// The worker drops its lexicon when a conversion fails, so the next request must carry the tuples again.
async function sendToLexicon(message: { convert?: string; commonWords?: CommonWordTuple[] }): Promise<Reply> {
  const target = getWorker()
  lexiconSent = true
  try {
    return await send({ lexicon: true, ...message }, target)
  } catch (err) {
    if (worker === target) lexiconSent = false
    throw err
  }
}

function sendLexicon(convert?: string): Promise<Reply> {
  if (lexiconSent) return sendToLexicon({ convert })
  return getImeCommonWords().then((commonWords) => sendToLexicon(lexiconSent ? { convert } : { convert, commonWords }))
}

/** Starts loading the tokenizer dictionary ahead of the first request. */
export const warmUp = () => send({}).then(() => undefined)
export const tokenize = (text: string) => send({ text }).then((r) => r.tokens ?? [])
/** Starts building the kana-to-kanji index ahead of the first conversion. */
export const prepareConversion = () => sendLexicon().then(() => undefined)
/** Converts kana into phrases with their candidate spellings. */
export const convertKana = (kana: string) => sendLexicon(kana).then((r) => r.phrases ?? [])
