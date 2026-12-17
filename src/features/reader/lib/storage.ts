import {
  isBoolean,
  isPlainObject,
  isStringArray,
  isStringRecord,
  readJson,
} from '@/lib/safe-storage'
import type { LanguageChoice } from '../components/LanguagePicker'
import type { DisplayOptions } from '../components/SentenceView'

export const READER_STORAGE_KEYS = {
  display: 'reader-display',
  history: 'reader-history',
  translateTo: 'reader-translateTo',
  kanjiOpen: 'reader-kanjiOpen',
  ime: 'reader-ime',
  imePicks: 'reader-ime-picks',
} as const

export const DEFAULT_DISPLAY_OPTIONS: DisplayOptions = { furigana: true, romaji: true }
export const DEFAULT_HISTORY: string[] = []
export const DEFAULT_LANGUAGE_CHOICE: LanguageChoice = { mode: 'auto' }
export const DEFAULT_KANJI_OPEN = true
export const DEFAULT_IME = false
export const DEFAULT_IME_PICKS: Record<string, string> = {}

export function isDisplayOptions(value: unknown): value is DisplayOptions {
  return (
    isPlainObject(value) &&
    typeof value.furigana === 'boolean' &&
    typeof value.romaji === 'boolean'
  )
}

export function isReaderHistory(value: unknown): value is string[] {
  return isStringArray(value)
}

export function isLanguageChoice(value: unknown): value is LanguageChoice {
  if (!isPlainObject(value)) return false
  if (value.mode === 'auto' || value.mode === 'en') return true
  return value.mode === 'custom' && typeof value.lang === 'string' && value.lang.length > 0
}

export function isImePicks(value: unknown): value is Record<string, string> {
  return isStringRecord(value)
}

export function readDisplayOptions(): DisplayOptions {
  return readJson(
    READER_STORAGE_KEYS.display,
    { ...DEFAULT_DISPLAY_OPTIONS },
    isDisplayOptions,
    { removeOnInvalid: true },
  )
}

export function readReaderHistory(): string[] {
  return readJson(
    READER_STORAGE_KEYS.history,
    [...DEFAULT_HISTORY],
    isReaderHistory,
    { removeOnInvalid: true },
  )
}

export function readLanguageChoice(): LanguageChoice {
  return readJson(
    READER_STORAGE_KEYS.translateTo,
    { ...DEFAULT_LANGUAGE_CHOICE },
    isLanguageChoice,
    { removeOnInvalid: true },
  )
}

export function readKanjiOpen(): boolean {
  return readJson(
    READER_STORAGE_KEYS.kanjiOpen,
    DEFAULT_KANJI_OPEN,
    isBoolean,
    { removeOnInvalid: true },
  )
}

export function readIme(): boolean {
  return readJson(
    READER_STORAGE_KEYS.ime,
    DEFAULT_IME,
    isBoolean,
    { removeOnInvalid: true },
  )
}

export function readImePicks(): Record<string, string> {
  return readJson(
    READER_STORAGE_KEYS.imePicks,
    { ...DEFAULT_IME_PICKS },
    isImePicks,
    { removeOnInvalid: true },
  )
}

/**
 * Validates every known `reader-*` localStorage key and removes any corrupted entries,
 * while leaving valid user history and preferences untouched.
 */
export function clearInvalidReaderStorage(): void {
  readDisplayOptions()
  readReaderHistory()
  readLanguageChoice()
  readKanjiOpen()
  readIme()
  readImePicks()
}
