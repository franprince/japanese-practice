/** Own acquisition state, shared requests, memory and background refreshes. */
import type { AcquisitionState, DatasetLanguage, StoredWordsetEnvelope, WordsetEvent, WordsetFetch, WordsetManifest, WordsetMetadata, WordsetStorage, WordsetTier, WordSets } from "./contracts"
import { ConsentRequired, wordsetFailure as failure, WordsetError } from "./errors"
import { resolveWordsetTierMetadata } from "./manifest"
import { normalizeLang, isMobileDevice, isSaveDataEnabled, recordConfirmation } from "./policy"
import { createWordsetEnvelope, hasValidEnvelopeShape, indexedDbStorage, isStoredWordsetEnvelope } from "./storage"
import { downloadWordsetWithEnvelope, fetchWordsetManifest } from "./transport"
import { validateWordset } from "./validation"
import { defaultWordsetDecoder, type WordsetDecoder } from "./worker-client"

const checkAbort = (signal?: AbortSignal) => { signal?.throwIfAborted() }
const downloadingPercent = (received: number, total: number | null) =>
  total && total > 0 ? Math.max(0, Math.min(99, Math.floor((received / total) * 100))) : 0
const DEFAULT_MANIFEST_CACHE_TTL_MS = 30_000

type Options = { consent?: boolean; signal?: AbortSignal; verifyCache?: boolean; tier?: WordsetTier }
type Operation = { controller: AbortController; promise: Promise<WordSets>; users: number }
type ManifestOperation = { controller: AbortController; promise: Promise<WordsetManifest>; users: number }
const FULL_TIER_RETRY_DELAYS_MS = [5_000, 30_000, 120_000]
export class WordsetAcquisition {
  private states = new Map<DatasetLanguage, AcquisitionState>()
  private readonly idleStates: Record<DatasetLanguage, AcquisitionState> = {
    en: { lang: "en", status: "idle" },
    es: { lang: "es", status: "idle" },
  }
  private memory = new Map<DatasetLanguage, WordSets>()
  private operations = new Map<DatasetLanguage, Operation>()
  private refreshing = new Map<DatasetLanguage, Promise<void>>()
  private cachedManifest: { manifest: WordsetManifest; fetchedAt: number } | null = null
  private inFlightManifest: ManifestOperation | null = null
  private awaitingFullTier = new Set<DatasetLanguage>()
  private stateListeners = new Set<(state: AcquisitionState) => void>()
  private eventListeners = new Set<(event: WordsetEvent) => void>()
  constructor(private deps: {
    storage: WordsetStorage; fetch: WordsetFetch; mobile: () => boolean
    confirmation: (lang: string, confirmed: boolean) => void
    decoder?: WordsetDecoder
    saveData?: () => boolean
    now?: () => number
    manifestCacheTtlMs?: number
    fullTierRetryDelays?: readonly number[]
  }) {}
  private get decoder(): WordsetDecoder {
    return this.deps.decoder ?? defaultWordsetDecoder
  }
  private isSaveData(): boolean {
    return (this.deps.saveData ?? isSaveDataEnabled)()
  }
  private now(): number {
    return this.deps.now ? this.deps.now() : Date.now()
  }
  private get manifestCacheTtlMs(): number {
    return this.deps.manifestCacheTtlMs ?? DEFAULT_MANIFEST_CACHE_TTL_MS
  }
  private loadManifest(options: { signal?: AbortSignal; forceRefresh?: boolean } = {}): Promise<WordsetManifest> {
    if (options.signal?.aborted) return Promise.reject(options.signal.reason)
    if (
      !options.forceRefresh &&
      this.cachedManifest &&
      (this.now() - this.cachedManifest.fetchedAt) < this.manifestCacheTtlMs
    ) {
      return Promise.resolve(this.cachedManifest.manifest)
    }
    let operation = this.inFlightManifest
    if (!operation || operation.controller.signal.aborted) {
      const controller = new AbortController()
      operation = { controller, users: 0, promise: Promise.resolve(null as unknown as WordsetManifest) }
      const current = operation
      operation.promise = Promise.resolve()
        .then(() => fetchWordsetManifest(this.deps.fetch, controller.signal))
        .then(manifest => {
          this.cachedManifest = { manifest, fetchedAt: this.now() }
          return manifest
        })
        .finally(() => {
          if (this.inFlightManifest === current) this.inFlightManifest = null
        })
      operation.promise.catch(() => {})
      this.inFlightManifest = operation
    }
    const shared = operation
    shared.users++
    return new Promise((resolve, reject) => {
      let settled = false
      const finish = (error?: unknown, manifest?: WordsetManifest) => {
        if (settled) return
        settled = true
        options.signal?.removeEventListener("abort", abort)
        shared.users--
        if (error !== undefined) reject(error)
        else resolve(manifest!)
      }
      const abort = () => {
        finish(options.signal!.reason)
        if (!shared.users) {
          if (this.inFlightManifest === shared) this.inFlightManifest = null
          shared.controller.abort()
        }
      }
      options.signal?.addEventListener("abort", abort, { once: true })
      shared.promise.then(manifest => finish(undefined, manifest), error => finish(error))
    })
  }
  async getMetadata(language: string, tier: WordsetTier = "full", signal?: AbortSignal): Promise<WordsetMetadata> {
    const lang = normalizeLang(language)
    const manifest = await this.loadManifest({ signal })
    return resolveWordsetTierMetadata(manifest.datasets[lang], tier)
  }
  peekMetadata(language: string, tier: WordsetTier = "full"): WordsetMetadata | null {
    if (!this.cachedManifest || (this.now() - this.cachedManifest.fetchedAt) >= this.manifestCacheTtlMs) {
      return null
    }
    return resolveWordsetTierMetadata(this.cachedManifest.manifest.datasets[normalizeLang(language)], tier)
  }
  state(lang: string): AcquisitionState {
    const normalized = normalizeLang(lang)
    return this.states.get(normalized) ?? this.idleStates[normalized]
  }
  subscribe(listener: (state: AcquisitionState) => void) {
    this.stateListeners.add(listener)
    return () => { this.stateListeners.delete(listener) }
  }
  subscribeUpdates(listener: (event: WordsetEvent) => void) {
    this.eventListeners.add(listener)
    return () => { this.eventListeners.delete(listener) }
  }
  private notify<T>(listeners: Set<(value: T) => void>, value: T) {
    for (const listener of listeners) {
      try { listener(value) }
      catch (error) { console.warn("Wordset subscriber failed", error) }
    }
  }
  private publish(state: AcquisitionState) {
    const previous = this.states.get(state.lang)
    if (
      state.status === "downloading" &&
      previous?.status === "downloading" &&
      downloadingPercent(state.received, state.total) === downloadingPercent(previous.received, previous.total)
    ) {
      return
    }
    this.states.set(state.lang, state)
    this.notify(this.stateListeners, state)
  }
  private emit(event: WordsetEvent) { this.notify(this.eventListeners, event) }
  private confirm(lang: DatasetLanguage, confirmed: boolean) {
    try { this.deps.confirmation(lang, confirmed) }
    catch (error) { this.emit({ type: "diagnostic", lang, error: failure(error, "storage") }) }
  }
  async readCache(language: string, signal?: AbortSignal): Promise<WordSets | null> {
    const lang = normalizeLang(language)
    checkAbort(signal)
    let raw: unknown
    try { raw = await this.deps.storage.read(lang) }
    catch (error) { checkAbort(signal); throw failure(error, "storage") }
    checkAbort(signal)
    if (raw === null || raw === undefined) {
      this.memory.delete(lang)
      this.confirm(lang, false)
      return null
    }
    try {
      return isStoredWordsetEnvelope(raw)
        ? await this.decoder.decodeEnvelope(raw, signal)
        : validateWordset(raw)
    }
    catch (error) {
      if (signal?.aborted || (error instanceof WordsetError && error.kind === "storage")) throw error
      this.memory.delete(lang)
      this.emit({ type: "diagnostic", lang, error: failure(error, "validation") })
      this.confirm(lang, false)
      try { await this.deps.storage.remove(lang) }
      catch (cause) { this.emit({ type: "diagnostic", lang, error: failure(cause, "storage") }) }
      return null
    }
  }
  private async verifyMobilePersistence(lang: DatasetLanguage, envelope: StoredWordsetEnvelope, signal?: AbortSignal): Promise<void> {
    let saved: unknown
    try { saved = await this.deps.storage.read(lang) }
    catch (error) { checkAbort(signal); throw failure(error, "storage") }
    checkAbort(signal)
    if (
      !hasValidEnvelopeShape(saved) ||
      saved.format !== envelope.format ||
      saved.version !== envelope.version ||
      saved.assetChecksum !== envelope.assetChecksum ||
      saved.bytes.byteLength !== envelope.bytes.byteLength ||
      !saved.bytes.every((byte, index) => byte === envelope.bytes[index])
    ) {
      this.memory.delete(lang)
      this.confirm(lang, false)
      throw new WordsetError("storage")
    }
  }
  private async persistValidated(lang: DatasetLanguage, data: WordSets, envelope: StoredWordsetEnvelope, signal?: AbortSignal): Promise<WordSets> {
    checkAbort(signal)
    try { await this.deps.storage.write(lang, envelope, signal) }
    catch (error) { throw failure(error, "storage") }
    checkAbort(signal)
    if (this.deps.mobile()) {
      await this.verifyMobilePersistence(lang, envelope, signal)
      this.confirm(lang, true)
    }
    this.memory.set(lang, data)
    return data
  }
  async prime(language: string, raw: unknown, signal?: AbortSignal): Promise<WordSets> {
    const lang = normalizeLang(language)
    const data = validateWordset(raw)
    return this.persistValidated(lang, data, createWordsetEnvelope(data), signal)
  }
  acquire(language: string, options: Options = {}): Promise<WordSets> {
    const lang = normalizeLang(language)
    if (options.signal?.aborted) return Promise.reject(options.signal.reason)
    const available = this.memory.get(lang)
    const state = this.state(lang)
    const memoryOnlyOnMobile = this.deps.mobile() && state.status === "ready" && state.persistence === "memory"
    if (available && !options.verifyCache && !memoryOnlyOnMobile) return Promise.resolve(available)
    let operation = this.operations.get(lang)
    if (!operation || operation.controller.signal.aborted) {
      const controller = new AbortController()
      operation = { controller, users: 0, promise: Promise.resolve(null as unknown as WordSets) }
      const current = operation
      operation.promise = Promise.resolve().then(() => this.run(lang, !!options.consent, controller.signal, options.tier)).finally(() => {
        if (this.operations.get(lang) === current) this.operations.delete(lang)
      })
      this.operations.set(lang, operation)
    }
    const shared = operation
    shared.users++
    return new Promise((resolve, reject) => {
      let settled = false
      const finish = (error?: unknown, data?: WordSets) => {
        if (settled) return
        settled = true
        options.signal?.removeEventListener("abort", abort)
        shared.users--
        if (error !== undefined) reject(error)
        else resolve(data!)
      }
      const abort = () => {
        finish(options.signal!.reason)
        if (!shared.users) {
          shared.controller.abort()
          this.publish({ lang, status: "awaiting-consent" })
        }
      }
      options.signal?.addEventListener("abort", abort, { once: true })
      shared.promise.then(data => finish(undefined, data), error => finish(error))
    })
  }
  private async run(lang: DatasetLanguage, consent: boolean, signal: AbortSignal, requestedTier?: WordsetTier): Promise<WordSets> {
    const publish = (state: AcquisitionState) => { checkAbort(signal); this.publish(state) }
    try {
      publish({ lang, status: "checking-cache" })
      let cached: WordSets | null = null
      try { cached = await this.readCache(lang, signal) }
      catch (error) {
        checkAbort(signal)
        if (this.deps.mobile()) throw error
        this.emit({ type: "diagnostic", lang, error: failure(error, "storage") })
      }
      checkAbort(signal)
      if (cached) {
        this.memory.set(lang, cached)
        this.confirm(lang, true)
        publish({ lang, status: "ready", persistence: "durable" })
        void this.revalidate(lang, cached)
        return cached
      }
      const mobileTier: WordsetTier = requestedTier ?? "mobile"
      const requiresConsent = this.deps.mobile() && (mobileTier === "full" || this.isSaveData())
      if (requiresConsent && !consent) {
        publish({ lang, status: "awaiting-consent" })
        throw new ConsentRequired("Wordset fetch blocked until user confirms")
      }
      publish({ lang, status: "downloading", received: 0, total: null })
      const progress = (received: number, total: number | null) => publish({ lang, status: "downloading", received, total })
      if (!this.deps.mobile()) {
        const manifestEntry = await this.getMetadata(lang, "full", signal)
        checkAbort(signal)
        const hasStarterTier = manifestEntry.mobile !== undefined && manifestEntry.mobile.checksum !== manifestEntry.checksum
        const downloaded = await downloadWordsetWithEnvelope(this.deps.fetch, lang, {
          signal, tier: hasStarterTier ? "mobile" : "full", metadata: manifestEntry, decoder: this.decoder, progress,
        })
        if (typeof downloaded === "string") throw new WordsetError("http")
        const { data, envelope } = downloaded
        if (hasStarterTier) {
          this.memory.set(lang, data)
          this.awaitingFullTier.add(lang)
          publish({ lang, status: "ready", persistence: "memory" })
          void this.upgradeToFull(lang, manifestEntry)
          return data
        }
        publish({ lang, status: "persisting" })
        try { await this.persistValidated(lang, data, envelope, signal) }
        catch (error) {
          checkAbort(signal)
          const warning = failure(error, "storage")
          this.memory.set(lang, data)
          publish({ lang, status: "ready", persistence: "memory", warning })
          this.emit({ type: "diagnostic", lang, error: warning })
          return data
        }
        publish({ lang, status: "ready", persistence: "durable" })
        return data
      }
      const metadata = await this.getMetadata(lang, mobileTier, signal)
      checkAbort(signal)
      const downloaded = await downloadWordsetWithEnvelope(this.deps.fetch, lang, {
        signal, tier: mobileTier, metadata, decoder: this.decoder, progress,
      })
      if (typeof downloaded === "string") throw new WordsetError("http")
      const { data, envelope } = downloaded
      publish({ lang, status: "persisting" })
      await this.persistValidated(lang, data, envelope, signal)
      publish({ lang, status: "ready", persistence: "durable" })
      return data
    } catch (error) {
      checkAbort(signal)
      if (error instanceof ConsentRequired) throw error
      this.cachedManifest = null
      const typed = failure(error, "network")
      publish({ lang, status: "failed", error: typed })
      throw typed
    }
  }
  private upgradeToFull(lang: DatasetLanguage, manifestEntry: WordsetMetadata, attempt = 0): Promise<void> {
    const existing = this.refreshing.get(lang)
    if (existing) return existing
    const pending = (async () => {
      let entry = manifestEntry
      if (attempt > 0) {
        // A deploy mid-session retires the captured checksum-named URL.
        try { entry = (await this.loadManifest({ forceRefresh: true })).datasets[lang] }
        catch (error) { this.emit({ type: "diagnostic", lang, error: failure(error, "network") }) }
      }
      let result: Awaited<ReturnType<typeof downloadWordsetWithEnvelope>>
      try {
        result = await downloadWordsetWithEnvelope(this.deps.fetch, lang, {
          metadata: entry, tier: "full", decoder: this.decoder,
        })
      } catch (error) {
        this.emit({ type: "diagnostic", lang, error: failure(error, "network") })
        this.retryFullTier(lang, entry, attempt)
        return
      }
      if (typeof result === "string") {
        this.retryFullTier(lang, entry, attempt)
        return
      }
      this.awaitingFullTier.delete(lang)
      try {
        await this.persistValidated(lang, result.data, result.envelope)
        this.publish({ lang, status: "ready", persistence: "durable" })
      } catch (error) {
        const warning = failure(error, "storage")
        this.memory.set(lang, result.data)
        this.publish({ lang, status: "ready", persistence: "memory", warning })
        this.emit({ type: "diagnostic", lang, error: warning })
      }
      this.emit({ type: "tier-upgraded", lang })
    })().finally(() => {
      if (this.refreshing.get(lang) === pending) this.refreshing.delete(lang)
    })
    this.refreshing.set(lang, pending)
    return pending
  }
  private retryFullTier(lang: DatasetLanguage, manifestEntry: WordsetMetadata, attempt: number) {
    const delay = (this.deps.fullTierRetryDelays ?? FULL_TIER_RETRY_DELAYS_MS)[attempt]
    if (delay === undefined) return
    setTimeout(() => {
      if (!this.awaitingFullTier.has(lang)) return
      void Promise.resolve(this.refreshing.get(lang)).then(() => {
        if (this.awaitingFullTier.has(lang)) void this.upgradeToFull(lang, manifestEntry, attempt + 1)
      })
    }, delay)
  }
  revalidate(language: string, cached: WordSets): Promise<void> {
    const lang = normalizeLang(language)
    const existing = this.refreshing.get(lang)
    if (existing) return existing
    const pending = (async () => {
      try {
        const tier = this.deps.mobile() ? "mobile" : "full"
        const manifest = await this.loadManifest({ forceRefresh: true })
        const metadata = resolveWordsetTierMetadata(manifest.datasets[lang], tier)
        const result = await downloadWordsetWithEnvelope(this.deps.fetch, lang, {
          checksum: cached.assetChecksum,
          metadataOnly: this.deps.mobile(),
          tier,
          metadata,
          decoder: this.decoder,
        })
        if (result === "not-modified") return
        if (result === "update-available") { this.emit({ type: result, lang }); return }
        await this.persistValidated(lang, result.data, result.envelope)
        this.emit({ type: "updated", lang })
      } catch (error) {
        this.emit({ type: "revalidation-failed", lang, error: failure(error, "network") })
      }
    })().finally(() => this.refreshing.delete(lang))
    this.refreshing.set(lang, pending)
    return pending
  }
  async update(language: string): Promise<WordSets> {
    const lang = normalizeLang(language)
    await this.refreshing.get(lang)
    const tier = this.deps.mobile() ? "mobile" : "full"
    const manifest = await this.loadManifest({ forceRefresh: true })
    const metadata = resolveWordsetTierMetadata(manifest.datasets[lang], tier)
    const downloaded = await downloadWordsetWithEnvelope(this.deps.fetch, lang, { tier, metadata, decoder: this.decoder })
    if (typeof downloaded === "string") throw new WordsetError("http")
    await this.persistValidated(lang, downloaded.data, downloaded.envelope)
    if (tier === "full") this.awaitingFullTier.delete(lang)
    this.publish({ lang, status: "ready", persistence: "durable" })
    this.emit({ type: "updated", lang })
    return downloaded.data
  }
}

export const wordsetAcquisition = new WordsetAcquisition({
  storage: indexedDbStorage, fetch: (...args) => fetch(...args),
  mobile: isMobileDevice, confirmation: recordConfirmation,
})
