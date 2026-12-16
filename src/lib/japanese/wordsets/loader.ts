/** Convenience operations delegating to the single acquisition service. */
import type { WordSets } from "@/types/api"
import { wordsetAcquisition } from "./acquisition"

export const loadWordSets = (lang?: string): Promise<WordSets> =>
  wordsetAcquisition.acquire(lang ?? "es")
export const updateWordset = (lang: string) => wordsetAcquisition.update(lang)
export const subscribeWordsetUpdates = (listener: Parameters<typeof wordsetAcquisition.subscribeUpdates>[0]) =>
  wordsetAcquisition.subscribeUpdates(listener)
