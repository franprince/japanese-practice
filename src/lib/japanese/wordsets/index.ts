/** Public runtime dataset API. Internal modules import their direct dependencies. */
export { WordsetAcquisition, wordsetAcquisition } from "./acquisition"
export { ConsentRequired, WordsetError } from "./errors"
export { normalizeLang, isMobileDevice, isSaveDataEnabled, getWordsetCacheKey } from "./policy"
export { fetchWordsetMetadata } from "./transport"
export { loadWordSets, updateWordset, subscribeWordsetUpdates } from "./loader"
export { createWordGroupMatcher, hasLazyDerivedBothForms } from "./compact"
export type { WordGroupMatcher } from "./compact"
export type { DatasetLanguage, WordsetEvent, WordsetFetch, WordSets } from "./contracts"
