/** Language/device selection and browser confirmation policy. */
import { removeKey, writeRaw } from "@/lib/safe-storage"
import type { DatasetLanguage } from "./contracts"

export const normalizeLang = (lang?: string): DatasetLanguage =>
  ["en", "ja"].includes(lang?.toLowerCase() ?? "") ? "en" : "es"
export const isMobileDevice = () => typeof window !== "undefined" && (
  window.matchMedia?.("(max-width: 768px)").matches ||
  /android|iphone|ipad|ipod|mobile|tablet/i.test(navigator.userAgent)
)
type NavigatorWithConnection = Navigator & {
  connection?: { saveData?: boolean }
}
export const isSaveDataEnabled = () =>
  typeof navigator !== "undefined" &&
  Boolean((navigator as NavigatorWithConnection).connection?.saveData)
export const getWordsetCacheKey = (lang: string) => `prod-${normalizeLang(lang)}`
const confirmationKey = (lang: string) => `wordset-confirmed-${normalizeLang(lang)}`
export function recordConfirmation(lang: string, confirmed: boolean) {
  if (confirmed) writeRaw(confirmationKey(lang), "1")
  else removeKey(confirmationKey(lang))
}
