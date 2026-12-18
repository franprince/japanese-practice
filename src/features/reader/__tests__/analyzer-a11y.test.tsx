import { LiveAnnouncerProvider } from '@/components/ui/live-region'
import { I18nProvider } from '@/lib/i18n'
import type { ReactElement } from 'react'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act, fireEvent, render as renderView, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useRef, useState } from 'react'
import { JapaneseTextarea } from '../components/JapaneseTextarea'
import { LanguagePicker, type LanguageChoice } from '../components/LanguagePicker'
import { DisplayControls, type DisplayOptions } from '../components/SentenceView'
import { LyricsView } from '../components/LyricsView'
import { ActiveKanji, KanjiChips, SegmentCard } from '../components/WordCard'
import type { Segment } from '../lib/analyze'
const render = (view: ReactElement) =>
  renderView(
    <I18nProvider initialLang="en">
      <LiveAnnouncerProvider>{view}</LiveAnnouncerProvider>
    </I18nProvider>,
  )

function politeSlots() {
  return Array.from(document.querySelectorAll('[data-live-announcer] [role="status"]')).map(
    (slot) => slot.textContent,
  )
}

import { resetTokenizerForTests } from '../lib/tokenizer'
import * as dictionary from '../lib/dictionary'
import type { Word } from '../lib/dictionary'
import type { Language } from '../lib/languages'
import { vi } from './vi'

type WorkerReply = { id: number; phrases?: { reading: string; candidates: string[] }[] }
type PendingConvert = { id: number; resolve: (phrases: { reading: string; candidates: string[] }[]) => void }

let pendingConverts: PendingConvert[] = []

class MockTokenizerWorker {
  onmessage: ((event: MessageEvent<WorkerReply>) => void) | null = null

  postMessage(message: { id: number; convert?: string }) {
    if (message.convert !== undefined) {
      pendingConverts.push({
        id: message.id,
        resolve: (phrases) => {
          this.onmessage?.({ data: { id: message.id, phrases } } as MessageEvent<WorkerReply>)
        },
      })
      return
    }
    queueMicrotask(() => {
      this.onmessage?.({ data: { id: message.id } } as MessageEvent<WorkerReply>)
    })
  }
}

function TextareaHarness({ ime }: { ime: boolean }) {
  const [value, setValue] = useState('')
  const ref = useRef<HTMLTextAreaElement>(null)
  return (
    <JapaneseTextarea
      aria-label="Japanese text"
      value={value}
      onValueChange={setValue}
      ime={ime}
      textareaRef={ref}
    />
  )
}

function LanguagePickerHarness({ languages, detected }: { languages: Language[]; detected?: string }) {
  const [choice, setChoice] = useState<LanguageChoice>({ mode: 'en' })
  return <LanguagePicker languages={languages} detected={detected} choice={choice} onChoice={setChoice} />
}

function DisplayControlsHarness() {
  const [options, setOptions] = useState<DisplayOptions>({ furigana: true, romaji: false })
  return <DisplayControls text="日本語" options={options} onOptions={setOptions} />
}

beforeAll(() => {
  const happyDOM = (window as unknown as { happyDOM?: { setURL: (url: string) => void } }).happyDOM
  if (location.href === 'about:blank' && happyDOM) {
    happyDOM.setURL('http://localhost:3000/analyzer')
  }
  vi.stubGlobal('Worker', MockTokenizerWorker)
  resetTokenizerForTests()
  vi.spyOn(dictionary, 'getImeCommonWords').mockResolvedValue([])
  vi.spyOn(dictionary, 'getKanji').mockImplementation((char) => char === '日' ? {
    char, meanings: ['day', 'sun', 'Japan'], onyomi: ['ニチ'], kunyomi: ['ひ'], strokeCount: 4, grade: 1, jlpt: 'N5',
  } : undefined)
})

afterEach(() => {
  pendingConverts = []
  localStorage.clear()
})

afterAll(() => {
  resetTokenizerForTests()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('JapaneseTextarea accessibility', () => {
  it('omits combobox ARIA attributes when IME is disabled', () => {
    render(<TextareaHarness ime={false} />)
    const textarea = screen.getByRole('textbox', { name: 'Japanese text' })
    expect(textarea).not.toHaveAttribute('role')
    expect(textarea).not.toHaveAttribute('aria-haspopup')
    expect(textarea).not.toHaveAttribute('aria-autocomplete')
    expect(textarea).not.toHaveAttribute('aria-expanded')
    expect(textarea).not.toHaveAttribute('aria-controls')
    expect(textarea).not.toHaveAttribute('aria-activedescendant')
  })

  it('sets combobox semantics when IME is enabled and renders only options inside role="listbox"', async () => {
    const user = userEvent.setup()
    render(<TextareaHarness ime={true} />)
    const combobox = screen.getByRole('combobox', { name: 'Japanese text' })
    expect(combobox).toHaveAttribute('aria-haspopup', 'listbox')
    expect(combobox).toHaveAttribute('aria-autocomplete', 'list')
    expect(combobox).toHaveAttribute('aria-expanded', 'false')
    expect(combobox).not.toHaveAttribute('aria-controls')
    expect(combobox).not.toHaveAttribute('aria-activedescendant')

    // Type "ka" to enter hiragana composition ("か"), then Space to trigger conversion.
    await user.click(combobox)
    await user.type(combobox, 'ka')
    expect(combobox).toHaveValue('か')

    fireEvent.keyDown(combobox, { key: ' ' })

    await waitFor(() => {
      const converting = screen.getByText('Converting…', { selector: 'p' })
      expect(converting).not.toHaveAttribute('role')
      expect(converting).not.toHaveAttribute('aria-live')
      expect(politeSlots()).toEqual(['Converting…', ''])
    })
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(combobox).toHaveAttribute('aria-expanded', 'false')
    expect(combobox).not.toHaveAttribute('aria-controls')

    // Resolve conversion candidates: listbox mounts with only role="option" children, pagination outside.
    expect(pendingConverts.length).toBeGreaterThan(0)
    act(() => {
      pendingConverts[0]!.resolve([{ reading: 'か', candidates: ['か', '蚊', '火'] }])
    })

    const listbox = await screen.findByRole('listbox', { name: 'Conversions' })
    expect(listbox).toHaveAttribute('id', 'ime-candidates')
    expect(combobox).toHaveAttribute('aria-expanded', 'true')
    expect(combobox).toHaveAttribute('aria-controls', 'ime-candidates')
    expect(combobox).toHaveAttribute('aria-activedescendant', 'ime-candidate-0')

    const directChildren = Array.from(listbox.children)
    expect(directChildren.length).toBe(3)
    for (const child of directChildren) {
      expect(child).toHaveAttribute('role', 'option')
    }

    const prevButton = screen.getByRole('button', { name: 'Previous' })
    const nextButton = screen.getByRole('button', { name: 'Next' })
    expect(listbox.contains(prevButton)).toBe(false)
    expect(listbox.contains(nextButton)).toBe(false)
    expect(listbox.closest('.ime-candidates')?.contains(prevButton)).toBe(true)
  })
})

describe('LanguagePicker accessibility and focus', () => {
  const languages: Language[] = [
    { code: 'FR', name: 'French' },
    { code: 'DE', name: 'German' },
    { code: 'ES', name: 'Spanish' },
  ]

  it('avoids dangling aria-controls when closed, names the listbox, retains focus on selection and Escape, and reopens on typing', async () => {
    const user = userEvent.setup()
    render(<LanguagePickerHarness languages={languages} />)

    const input = screen.getByRole('combobox', { name: 'Other language' })
    expect(input).toHaveAttribute('aria-autocomplete', 'list')
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(input).not.toHaveAttribute('aria-controls')
    expect(input).not.toHaveAttribute('aria-activedescendant')

    await user.click(input)
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(input).not.toHaveAttribute('aria-controls')

    await user.type(input, 'fr')
    const listbox = screen.getByRole('listbox', { name: 'Translation languages' })
    expect(input).toHaveAttribute('aria-expanded', 'true')
    expect(input).toHaveAttribute('aria-controls', listbox.id)
    expect(input).toHaveAttribute('aria-activedescendant', `${listbox.id}-0`)

    // Selecting with Enter keeps focus on the combobox and closes the listbox.
    await user.keyboard('{Enter}')
    expect(input).toHaveFocus()
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(input).not.toHaveAttribute('aria-controls')

    // Pressing Escape after reopening closes the listbox without blurring.
    await user.clear(input)
    await user.type(input, 'ger')
    expect(screen.getByRole('listbox', { name: 'Translation languages' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(input).toHaveFocus()
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(input).toHaveAttribute('aria-expanded', 'false')

    // Typing again while still focused reopens suggestions without requiring blur and refocus.
    await user.clear(input)
    await user.type(input, 'sp')
    expect(screen.getByRole('listbox', { name: 'Translation languages' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Spanish/i })).toBeInTheDocument()
  })
})

describe('DisplayControls accessible names', () => {
  it('aligns furigana and romaji toggle chip accessible names with their visible text', () => {
    render(<DisplayControlsHarness />)

    const furiganaChip = screen.getByRole('button', { name: 'ふりがな (Furigana)' })
    expect(furiganaChip).toHaveTextContent('ふりがな')
    expect(furiganaChip).toHaveAttribute('title', 'Furigana')

    const romajiChip = screen.getByRole('button', { name: 'Romaji' })
    expect(romajiChip).toHaveTextContent('Romaji')
    expect(romajiChip).not.toHaveAttribute('aria-label')
  })

  it('omits duplicate furigana suffix and localizes romaji chip and lyrics summary in Japanese', async () => {
    renderView(
      <I18nProvider initialLang="ja">
        <div>
          <DisplayControlsHarness />
          <LyricsView
            text="水"
            lines={[{ text: '水', segments: [] }]}
            options={{ furigana: true, romaji: true }}
            onOptions={() => {}}
            language={{ languages: [], choice: { mode: 'auto' }, onChoice: () => {} }}
            onSelect={() => {}}
            onKanji={() => {}}
          />
        </div>
      </I18nProvider>,
    )

    const romajiButtons = await screen.findAllByRole('button', { name: 'ローマ字' })
    expect(romajiButtons.length).toBeGreaterThanOrEqual(1)

    const furiganaButtons = screen.getAllByRole('button', { name: 'ふりがな' })
    expect(furiganaButtons.length).toBeGreaterThanOrEqual(1)
    for (const button of furiganaButtons) {
      expect(button).toHaveAttribute('aria-label', 'ふりがな')
      expect(button.getAttribute('aria-label')).not.toContain('ふりがな (ふりがな)')
    }

    expect(screen.getByText((_content, element) => element?.tagName === 'SUMMARY' && element.textContent === 'かな / ローマ字')).toBeInTheDocument()
  })
})

describe('WordCard accessible names', () => {
  const makeWord = (id: number, senseCount: number): Word => ({
    id,
    kanji: ['日'],
    kana: ['ひ'],
    senses: Array.from({ length: senseCount }, (_, i) => ({
      pos: ['noun'],
      glosses: [`meaning ${i + 1}`],
      notes: [],
    })),
    common: true,
    jlpt: 'N5',
  })

  it('prefixes collapsed More buttons with +{count} and preserves descriptive expanded labels', async () => {
    const user = userEvent.setup()
    const segment: Segment = {
      index: 0,
      type: 'word',
      surface: '日',
      base: '日',
      reading: 'ひ',
      romaji: 'hi',
      furigana: [{ text: '日', rt: 'ひ' }],
      posLabel: 'noun',
      parts: [],
      entries: [makeWord(1, 8), makeWord(2, 1), makeWord(3, 1)],
    }

    render(<SegmentCard segment={segment} onKanji={() => {}} />)

    const moreMeanings = screen.getByRole('button', { name: '+3 more meanings' })
    expect(moreMeanings).toHaveTextContent('+3')
    expect(moreMeanings.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    await user.click(moreMeanings)
    expect(screen.getByRole('button', { name: 'Fewer meanings' })).toBeInTheDocument()

    const moreMatches = screen.getByRole('button', { name: '+2 other dictionary matches' })
    expect(moreMatches).toHaveTextContent('+2')
    await user.click(moreMatches)
    expect(screen.getByRole('button', { name: 'Hide other dictionary matches' })).toBeInTheDocument()
  })

  it('uses visible kanji and meanings as KanjiChips accessible name while keeping title tooltip', () => {
    render(
      <ActiveKanji value="日">
        <KanjiChips text="日" onKanji={() => {}} />
      </ActiveKanji>,
    )

    const chip = screen.getByRole('button', { name: '日 day, sun' })
    expect(chip).not.toHaveAttribute('aria-label')
    expect(chip).toHaveAttribute('title', 'Show 日 in the kanji panel')
    expect(chip).toHaveAttribute('aria-pressed', 'true')
  })
})

describe('LyricsView live-region announcements', () => {
  it('announces translating once per pending transition without mounting per-group role="status" nodes', async () => {
    const lines = [
      { text: '猫を見た', segments: [] },
      { text: '犬も見た', segments: [] },
    ]
    const language = { languages: [], choice: { mode: 'auto' as const }, onChoice: () => {} }
    const viewProps = {
      text: '猫を見た\n犬も見た',
      lines,
      options: { furigana: true, romaji: true },
      onOptions: () => {},
      language,
      onSelect: () => {},
      onKanji: () => {},
    }

    const { container, rerender } = render(
      <LyricsView {...viewProps} translation={{ status: 'loading' }} />,
    )

    const inlineStatuses = Array.from(container.querySelectorAll('[role="status"]')).filter(
      (el) => !el.closest('[data-live-announcer]'),
    )
    expect(inlineStatuses).toHaveLength(0)

    await waitFor(() => {
      expect(politeSlots()).toEqual(['Translating', ''])
    })

    // Re-rendering while still pending must not duplicate the announcement.
    rerender(
      <I18nProvider initialLang="en">
        <LiveAnnouncerProvider>
          <LyricsView {...viewProps} selected={0} translation={{ status: 'loading' }} />
        </LiveAnnouncerProvider>
      </I18nProvider>,
    )
    expect(politeSlots()).toEqual(['Translating', ''])

    // Transitioning done -> loading announces once again via the alternate slot.
    rerender(
      <I18nProvider initialLang="en">
        <LiveAnnouncerProvider>
          <LyricsView {...viewProps} translation={{ status: 'done', value: 'Saw a cat\nSaw a dog', provider: 'DeepL' }} />
        </LiveAnnouncerProvider>
      </I18nProvider>,
    )
    rerender(
      <I18nProvider initialLang="en">
        <LiveAnnouncerProvider>
          <LyricsView {...viewProps} translation={{ status: 'loading' }} />
        </LiveAnnouncerProvider>
      </I18nProvider>,
    )
    await waitFor(() => {
      expect(politeSlots()).toEqual(['', 'Translating'])
    })
  })
})
