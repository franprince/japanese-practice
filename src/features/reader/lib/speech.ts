export const isSpeechAvailable = () => typeof window !== 'undefined' && 'speechSynthesis' in window
const canSpeak = isSpeechAvailable()

export type SpeechErrorCode = 'unavailable' | 'playback_failed'

export type SpeakCallbacks = {
  onStart?: () => void
  onEnd?: () => void
  onError?: (code: SpeechErrorCode) => void
}

let voice: SpeechSynthesisVoice | undefined
function japaneseVoice() {
  voice ??= speechSynthesis.getVoices().find((v) => v.lang.replace('_', '-').startsWith('ja'))
  return voice
}
if (canSpeak) speechSynthesis.addEventListener?.('voiceschanged', () => (voice = undefined))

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
    u.lang = 'ja-JP'
    u.rate = rate
    const v = japaneseVoice()
    if (v) u.voice = v
    u.onstart = () => callbacks?.onStart?.()
    u.onend = () => callbacks?.onEnd?.()
    u.onerror = (event) => {
      if (event?.error === 'canceled' || event?.error === 'interrupted') {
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
