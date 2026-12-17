import kuromoji, { type IpadicFeatures, type Tokenizer } from 'kuromoji'
import { convert, type Lexicon } from './convert'
import type { RawWord } from './dictionary'
import { commonWords, kuromojiLexiconAsync } from './lexicon'

let tokenizer: Promise<Tokenizer<IpadicFeatures>> | undefined
let lexicon: Promise<Lexicon> | undefined

function build(dicPath: string) {
  tokenizer ??= new Promise<Tokenizer<IpadicFeatures>>((resolve, reject) =>
    kuromoji.builder({ dicPath }).build((err, t) => (err ? reject(err) : resolve(t))),
  ).catch((err) => {
    tokenizer = undefined
    throw err
  })
  return tokenizer
}

// Built cooperatively in chunks once the input method is used so tokenize requests are not blocked.
function buildLexicon(dicPath: string, commonUrl: string) {
  lexicon ??= Promise.all([
    build(dicPath),
    fetch(commonUrl).then((res) => (res.ok ? (res.json() as Promise<RawWord[]>) : [])),
  ])
    .then(([t, common]) => kuromojiLexiconAsync(t, commonWords(common)))
    .catch((err) => {
      lexicon = undefined
      throw err
    })
  return lexicon
}

type Request = { id: number; dicPath: string; text?: string; convert?: string; commonUrl?: string }

self.onmessage = async (e: MessageEvent<Request>) => {
  const { id, dicPath, text, commonUrl } = e.data
  try {
    if (commonUrl !== undefined) {
      const lex = await buildLexicon(dicPath, commonUrl)
      self.postMessage({ id, phrases: e.data.convert ? convert(e.data.convert, lex) : [] })
      return
    }
    const t = await build(dicPath)
    self.postMessage({ id, tokens: text === undefined ? [] : t.tokenize(text) })
  } catch (err) {
    if (commonUrl !== undefined) lexicon = undefined
    else tokenizer = undefined
    self.postMessage({ id, error: String(err) })
  }
}
