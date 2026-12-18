export const isSpeechAvailable = () =>
  typeof window !== "undefined" && "speechSynthesis" in window && Boolean(window.speechSynthesis)

export type SpeechErrorCode = 'unavailable' | 'playback_failed'
export type JapaneseVoiceStatus = 'available' | 'no_ja_voice' | 'unsupported'

type SpeakCallbacks = {
  onStart?: () => void
  onEnd?: () => void
  onError?: (code: SpeechErrorCode) => void
}

function isJapaneseVoice(v: SpeechSynthesisVoice): boolean {
  return v.lang.replace("_", "-").toLowerCase().startsWith("ja")
}

function getVoicesSafe(): SpeechSynthesisVoice[] {
  if (!isSpeechAvailable()) return []
  try {
    return window.speechSynthesis.getVoices?.() ?? []
  } catch {
    return []
  }
}

function japaneseVoice(): SpeechSynthesisVoice | undefined {
  return getVoicesSafe().find(isJapaneseVoice)
}

let cachedVoiceStatus: JapaneseVoiceStatus | undefined
let cachedSynth: SpeechSynthesis | undefined
const voiceStatusSubscribers = new Set<() => void>()
let activeSynth: SpeechSynthesis | undefined

function clearVoiceStatusCache(): void {
  cachedVoiceStatus = undefined
  cachedSynth = undefined
}

function computeJapaneseVoiceStatus(): JapaneseVoiceStatus {
  if (!isSpeechAvailable()) return "unsupported"
  const voices = getVoicesSafe()
  if (voices.length === 0) return "available"
  return voices.some(isJapaneseVoice) ? "available" : "no_ja_voice"
}

function notifyVoiceStatusSubscribers(): void {
  for (const subscriber of voiceStatusSubscribers) {
    subscriber()
  }
}

function handleVoicesChanged(): void {
  if (!isSpeechAvailable()) {
    const previousStatus = cachedVoiceStatus
    clearVoiceStatusCache()
    if (previousStatus !== "unsupported") {
      notifyVoiceStatusSubscribers()
    }
    return
  }
  const synth = window.speechSynthesis
  const previousStatus = cachedSynth === synth ? cachedVoiceStatus : undefined
  const nextStatus = computeJapaneseVoiceStatus()
  cachedSynth = synth
  cachedVoiceStatus = nextStatus
  if (previousStatus !== nextStatus) {
    notifyVoiceStatusSubscribers()
  }
}

export function getJapaneseVoiceStatus(): JapaneseVoiceStatus {
  if (!isSpeechAvailable()) {
    clearVoiceStatusCache()
    return "unsupported"
  }
  const synth = window.speechSynthesis
  // Only trust the cache while a voiceschanged listener keeps it fresh.
  if (activeSynth !== synth) {
    clearVoiceStatusCache()
    return computeJapaneseVoiceStatus()
  }
  if (cachedVoiceStatus !== undefined && cachedSynth === synth) {
    return cachedVoiceStatus
  }
  cachedSynth = synth
  cachedVoiceStatus = computeJapaneseVoiceStatus()
  return cachedVoiceStatus
}

export function subscribeJapaneseVoiceStatus(listener: () => void): () => void {
  if (!isSpeechAvailable()) return () => {}
  const synth = window.speechSynthesis
  voiceStatusSubscribers.add(listener)

  if (activeSynth && activeSynth !== synth) {
    activeSynth.removeEventListener?.("voiceschanged", handleVoicesChanged)
    activeSynth = undefined
    if (cachedSynth !== synth) {
      clearVoiceStatusCache()
    }
  }

  if (activeSynth !== synth && typeof synth.addEventListener === "function") {
    synth.addEventListener("voiceschanged", handleVoicesChanged)
    activeSynth = synth
  }

  return () => {
    voiceStatusSubscribers.delete(listener)
    if (voiceStatusSubscribers.size === 0) {
      if (activeSynth) {
        activeSynth.removeEventListener?.("voiceschanged", handleVoicesChanged)
        activeSynth = undefined
      }
      clearVoiceStatusCache()
    }
  }
}

export function stopSpeech(): void {
  if (!isSpeechAvailable()) return
  try {
    speechSynthesis.cancel()
  } catch {
    // Ignore errors from unsupported or restricted speech synthesis implementations
  }
}

export function speak(text: string, rate = 0.9, callbacks?: SpeakCallbacks): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
    callbacks?.onError?.('unavailable')
    return false
  }
  try {
    speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(text)
    u.lang = "ja-JP"
    u.rate = rate
    const v = japaneseVoice()
    if (v) u.voice = v
    u.onstart = () => callbacks?.onStart?.()
    u.onend = () => callbacks?.onEnd?.()
    u.onerror = (event) => {
      if (event?.error === "canceled" || event?.error === "interrupted") {
        callbacks?.onEnd?.()
        return
      }
      callbacks?.onError?.('playback_failed')
    }
    speechSynthesis.speak(u)
    return true
  } catch {
    callbacks?.onError?.('playback_failed')
    return false
  }
}
