/** Public runtime dataset API. Internal modules import their direct dependencies. */
export { WordsetAcquisition, wordsetAcquisition } from "./acquisition"
export { ConsentRequired, WordsetError } from "./errors"
export type { FailureKind } from "./errors"
export { normalizeLang, isMobileDevice, getWordsetCacheKey } from "./policy"
export { fetchWordsetMetadata } from "./transport"
export { loadWordSets, updateWordset, subscribeWordsetUpdates } from "./loader"
export { EMPTY_ROMAJI_KANA_RE, isValidatedCompactWordList } from "./compact"
export type { AcquisitionState, DatasetLanguage, WordsetAssetMetadata, WordsetEvent, WordsetFetch, WordsetManifest, WordsetMetadata, WordsetStorage, WordsetTier, WordSets } from "./contracts"
