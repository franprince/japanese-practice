declare module 'kuromoji/src/loader/DictionaryLoader' {
  export interface DynamicDictionariesInstance {
    loadTrie(baseBuffer: Int32Array, checkBuffer: Int32Array): void
    loadTokenInfoDictionaries(
      tokenInfoBuffer: Uint8Array,
      posBuffer: Uint8Array,
      targetMapBuffer: Uint8Array,
    ): void
    loadConnectionCosts(ccBuffer: Int16Array): void
    loadUnknownDictionaries(
      unkBuffer: Uint8Array,
      unkPosBuffer: Uint8Array,
      unkMapBuffer: Uint8Array,
      catMapBuffer: Uint8Array,
      compatCatMapBuffer: Uint32Array,
      invokeDefBuffer: Uint8Array,
    ): void
  }

  export default class DictionaryLoader {
    dic: DynamicDictionariesInstance
    dic_path: string
    constructor(dicPath: string)
    loadArrayBuffer(file: string, callback: (err: unknown, buffer?: ArrayBuffer) => void): void
    load(callback: (err: unknown, dic: DynamicDictionariesInstance) => void): void
  }
}

declare module 'kuromoji/src/Tokenizer' {
  import type { IpadicFeatures, Tokenizer as KuromojiTokenizer } from 'kuromoji'
  import type { DynamicDictionariesInstance } from 'kuromoji/src/loader/DictionaryLoader'

  interface TokenizerConstructor {
    new (dic: DynamicDictionariesInstance): KuromojiTokenizer<IpadicFeatures>
  }

  const Tokenizer: TokenizerConstructor
  export default Tokenizer
}
