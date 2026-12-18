import { I18nProvider } from "@/lib/i18n"
import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { fireEvent, render, screen } from '@testing-library/react'
import ReaderApp from '../reader-app'
import * as dictionary from '../lib/dictionary'
import * as tokenizer from '../lib/tokenizer'
import * as languages from '../lib/languages'

let restoreMocks: () => void

beforeEach(() => {
  const win = window as unknown as { happyDOM?: { setURL: (url: string) => void } }
  win.happyDOM?.setURL('http://localhost:3000/analyzer')
  const replaceState = spyOn(window.history, 'replaceState').mockImplementation(() => {})
  const core = spyOn(dictionary, 'loadCore').mockResolvedValue({ words: 'test', kanji: 'test' } as never)
  const rest = spyOn(dictionary, 'loadRest').mockResolvedValue(0 as never)
  const warm = spyOn(tokenizer, 'warmUp').mockResolvedValue(undefined)
  const langs = spyOn(languages, 'detectLanguages').mockResolvedValue({ languages: [], translationConfigured: false, detected: 'en' })
  restoreMocks = () => {
    replaceState.mockRestore()
    core.mockRestore()
    rest.mockRestore()
    warm.mockRestore()
    langs.mockRestore()
  }
})

afterEach(() => {
  restoreMocks()
  localStorage.clear()
})

describe('ReaderApp input-type radiogroup', () => {
  it('uses roving tabIndex and supports Arrow, Home, and End navigation with wrap-around', () => {
    render(<I18nProvider initialLang="en"><ReaderApp title="Text Analyzer" /></I18nProvider>)

    const radios = screen.getAllByRole('radio')
    expect(radios).toHaveLength(4)

    // Initially Auto is checked and tabbable; others have tabIndex -1
    expect(radios[0]).toHaveAttribute('aria-checked', 'true')
    expect(radios[0]).toHaveAttribute('tabindex', '0')
    expect(radios[1]).toHaveAttribute('tabindex', '-1')
    expect(radios[2]).toHaveAttribute('tabindex', '-1')
    expect(radios[3]).toHaveAttribute('tabindex', '-1')

    // ArrowRight moves to Japanese
    radios[0]!.focus()
    fireEvent.keyDown(radios[0]!, { key: 'ArrowRight' })
    expect(radios[1]).toHaveAttribute('aria-checked', 'true')
    expect(radios[1]).toHaveAttribute('tabindex', '0')
    expect(radios[0]).toHaveAttribute('tabindex', '-1')
    expect(document.activeElement).toBe(radios[1]!)

    // ArrowDown moves to Romaji
    fireEvent.keyDown(radios[1]!, { key: 'ArrowDown' })
    expect(radios[2]).toHaveAttribute('aria-checked', 'true')
    expect(document.activeElement).toBe(radios[2]!)

    // End moves to English
    fireEvent.keyDown(radios[2]!, { key: 'End' })
    expect(radios[3]).toHaveAttribute('aria-checked', 'true')
    expect(document.activeElement).toBe(radios[3]!)

    // ArrowRight wraps from English to Auto
    fireEvent.keyDown(radios[3]!, { key: 'ArrowRight' })
    expect(radios[0]).toHaveAttribute('aria-checked', 'true')
    expect(document.activeElement).toBe(radios[0]!)

    // ArrowLeft wraps from Auto to English
    fireEvent.keyDown(radios[0]!, { key: 'ArrowLeft' })
    expect(radios[3]).toHaveAttribute('aria-checked', 'true')
    expect(document.activeElement).toBe(radios[3]!)

    // ArrowUp moves to Romaji
    fireEvent.keyDown(radios[3]!, { key: 'ArrowUp' })
    expect(radios[2]).toHaveAttribute('aria-checked', 'true')
    expect(document.activeElement).toBe(radios[2]!)

    // Home moves to Auto
    fireEvent.keyDown(radios[2]!, { key: 'Home' })
    expect(radios[0]).toHaveAttribute('aria-checked', 'true')
    expect(document.activeElement).toBe(radios[0]!)
  })

  it('exposes a non-color dot and programmatic (detected) label when Auto detects input type', () => {
    render(<I18nProvider initialLang="en"><ReaderApp title="Text Analyzer" /></I18nProvider>)

    const textarea = screen.getByLabelText('Text to read')
    fireEvent.change(textarea, { target: { value: '日本語' } })

    const japaneseRadio = screen.getByRole('radio', { name: /Japanese\s*\(detected\)/i })
    expect(japaneseRadio).toHaveAttribute('data-detected', 'true')
    expect(japaneseRadio.querySelector('.seg-detected-dot[aria-hidden="true"]')).not.toBeNull()
    expect(japaneseRadio.querySelector('.sr-only')?.textContent).toContain('(detected)')
  })
})
