import kuromoji, { type IpadicFeatures, type Tokenizer } from 'kuromoji'
import { convert, type Lexicon } from './convert'
import { buildBrowserTokenizer } from './dictionary-loader'
import { commonWordsFromTuples, kuromojiLexiconAsync, type CommonWordTuple } from './lexicon'

let tokenizer: Promise<Tokenizer<IpadicFeatures>> | undefined
let lexicon: Promise<Lexicon> | undefined

function isRemoteDicPath(dicPath: string): boolean {
  return /^https?:\/\//i.test(dicPath)
}

function build(dicPath: string) {
  tokenizer ??= (
    isRemoteDicPath(dicPath)
      ? buildBrowserTokenizer(dicPath)
      : new Promise<Tokenizer<IpadicFeatures>>((resolve, reject) =>
          kuromoji.builder({ dicPath }).build((err, t) => (err ? reject(err) : resolve(t))),
        )
  ).catch((err) => {
    tokenizer = undefined
    throw err
  })
  return tokenizer
}

// Built cooperatively in chunks once the input method is used so tokenize requests are not blocked.
function buildLexicon(dicPath: string, tuples?: CommonWordTuple[]) {
  if (!lexicon) {
    if (!tuples) {
      return Promise.reject(new Error('Common word lexicon tuples are required to initialize conversion'))
    }
    lexicon = build(dicPath)
      .then((t) => kuromojiLexiconAsync(t, commonWordsFromTuples(tuples)))
      .catch((err) => {
        lexicon = undefined
        throw err
      })
  }
  return lexicon
}

type Request = {
  id: number
  dicPath: string
  text?: string
  convert?: string
  lexicon?: boolean
  commonWords?: CommonWordTuple[]
}

self.onmessage = async (e: MessageEvent<Request>) => {
  const { id, dicPath, text, convert: kana, lexicon: useLexicon, commonWords: tuples } = e.data
  const isLexiconRequest = Boolean(useLexicon || tuples !== undefined || kana !== undefined)
  try {
    if (isLexiconRequest) {
      const lex = await buildLexicon(dicPath, tuples)
      self.postMessage({ id, phrases: kana ? convert(kana, lex) : [] })
      return
    }
    const t = await build(dicPath)
    self.postMessage({ id, tokens: text === undefined ? [] : t.tokenize(text) })
  } catch (err) {
    if (isLexiconRequest) lexicon = undefined
    else tokenizer = undefined
    self.postMessage({ id, error: String(err) })
  }
}
