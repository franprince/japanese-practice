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

export function getJapaneseVoiceStatus(): JapaneseVoiceStatus {
  if (!isSpeechAvailable()) return "unsupported"
  const voices = getVoicesSafe()
  if (voices.length === 0) return "available"
  return voices.some(isJapaneseVoice) ? "available" : "no_ja_voice"
}

export function subscribeJapaneseVoiceStatus(listener: () => void): () => void {
  if (!isSpeechAvailable()) return () => {}
  const synth = window.speechSynthesis
  if (!synth || typeof synth.addEventListener !== "function") return () => {}
  const onVoicesChanged = () => listener()
  synth.addEventListener("voiceschanged", onVoicesChanged)
  return () => {
    synth.removeEventListener?.("voiceschanged", onVoicesChanged)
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
