/** Pure contract for build tools and dataset fixtures; no browser acquisition. */
export { validateWordset } from "./validation"
export {
  encodeCompactWordset,
  decodeCompactWordset,
  COMPACT_WORDSET_FORMAT,
  COMPACT_WORDSET_V1_FORMAT,
  COMPACT_WORDSET_V2_FORMAT,
} from "./compact"
export { buildMobileWordset, MOBILE_WORDSET_CAP } from "./tier"
export { validateManifest, resolveWordsetTierMetadata, WORDSET_MANIFEST_URL } from "./manifest"
export type {
  DatasetLanguage,
  WordsetAssetMetadata,
  WordsetMetadata,
  WordsetManifest,
  WordsetTier,
  WordSets,
} from "./contracts"
