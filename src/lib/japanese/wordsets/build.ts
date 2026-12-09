/** Pure contract for build tools and dataset fixtures; no browser acquisition. */
export { validateWordset } from "./validation"
export { encodeCompactWordset, decodeCompactWordset, COMPACT_WORDSET_FORMAT } from "./compact"
export { validateManifest, WORDSET_MANIFEST_URL } from "./manifest"
export type { DatasetLanguage, WordsetMetadata, WordsetManifest, WordSets } from "./contracts"
