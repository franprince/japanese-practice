import { I18nProvider } from "@/lib/i18n"
import type { ReactElement } from "react"
import { afterEach, describe, expect, it, spyOn } from 'bun:test'
import { cleanup, render as mount, screen } from '@testing-library/react'
import { DisplayControls, TranscriptionRows } from '../components/SentenceView'
import { KanjiChips, SegmentCard } from '../components/WordCard'
import { KanjiDetails } from '../components/KanjiSheet'
import { LyricsView } from '../components/LyricsView'
import ReaderApp from '../reader-app'
import type { Segment } from '../lib/analyze'
import * as dictionary from '../lib/dictionary'
import * as languages from '../lib/languages'
import * as tokenizer from '../lib/tokenizer'

const render = (node: ReactElement) => mount(<I18nProvider initialLang="en">{node}</I18nProvider>)
afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe('reader language attributes', () => {
  it('tags furigana toggle and kana transcription rows with lang="ja" while omitting lang on romaji', () => {
    render(
      <div>
        <DisplayControls text="水" options={{ furigana: true, romaji: true }} onOptions={() => {}} />
        <TranscriptionRows hiragana="みず" romaji="mizu" />
      </div>,
    )
    expect(screen.getByText('ふりがな')).toHaveAttribute('lang', 'ja')
    expect(screen.getByText('みず')).toHaveAttribute('lang', 'ja')
    expect(screen.getByText('ミズ')).toHaveAttribute('lang', 'ja')
    expect(screen.getByText('mizu')).not.toHaveAttribute('lang')
  })

  it('tags kanji chips, headword ruby, alternate spellings, and inflection pieces in WordCard', () => {
    const segment: Segment = {
      type: 'word',
      index: 0,
      surface: '読んで',
      base: '読む',
      reading: 'よんで',
      romaji: 'yonde',
      furigana: [{ text: '読', rt: 'よ' }, { text: 'んで' }],
      posLabel: 'verb',
      parts: [
        { surface: '読ん', base: '読む', note: 'stem' },
        { surface: 'で', base: 'て', note: 'te-form' },
      ],
      entries: [
        {
          id: 1,
          kanji: ['読む', '詠む'],
          kana: ['よむ'],
          senses: [{ pos: ['godan verb'], notes: [], glosses: ['to read'] }],
          common: true,
          jlpt: 'N5',
        },
      ],
    }

    const { container } = render(
      <div>
        <SegmentCard segment={segment} onKanji={() => {}} />
        <KanjiChips text="水" onKanji={() => {}} />
      </div>,
    )

    expect(screen.getByText('詠む')).toHaveAttribute('lang', 'ja')
    expect(screen.getByText('読ん')).toHaveAttribute('lang', 'ja')
    expect(screen.getByText('で')).toHaveAttribute('lang', 'ja')
    expect(screen.getByTitle('Dictionary form')).toHaveAttribute('lang', 'ja')
    expect(screen.getByRole('button', { name: '水' }).querySelector('span')).toHaveAttribute('lang', 'ja')
    expect(container.querySelector('div[lang="ja"] ruby')).not.toBeNull()
  })

  it('tags fallback kanji glyph with lang="ja" in KanjiDetails', () => {
    const strokesSpy = spyOn(dictionary, 'getStrokes').mockResolvedValue(undefined)
    try {
      const { container } = render(<KanjiDetails char="水" onKanji={() => {}} />)
      const glyph = container.querySelector('.font-hand.text-8xl')
      expect(glyph).not.toBeNull()
      expect(glyph?.textContent).toBe('水')
      expect(glyph).toHaveAttribute('lang', 'ja')
    } finally {
      strokesSpy.mockRestore()
    }
  })

  it('tags かな inside かな / romaji with lang="ja" in LyricsView', () => {
    render(
      <LyricsView
        text="水"
        lines={[
          {
            text: '水',
            segments: [
              {
                type: 'word',
                index: 0,
                surface: '水',
                base: '水',
                reading: 'みず',
                romaji: 'mizu',
                furigana: [{ text: '水', rt: 'みず' }],
                posLabel: 'noun',
                parts: [],
                entries: [],
              },
            ],
          },
        ]}
        options={{ furigana: true, romaji: true }}
        onOptions={() => {}}
        language={{ languages: [], choice: { mode: 'auto' }, onChoice: () => {} }}
        onSelect={() => {}}
        onKanji={() => {}}
      />,
    )
    expect(screen.getByText('かな')).toHaveAttribute('lang', 'ja')
  })

  it('uses the UI language on the reader, and lang="ja" only on Japanese example chips', () => {
    const happyDom = (window as unknown as { happyDOM?: { setURL: (url: string) => void } }).happyDOM
    happyDom?.setURL('http://localhost:3000/analyzer')
    const loadCoreSpy = spyOn(dictionary, 'loadCore').mockImplementation(() => new Promise(() => {}))
    const warmUpSpy = spyOn(tokenizer, 'warmUp').mockImplementation(() => new Promise(() => {}))
    const detectLanguagesSpy = spyOn(languages, 'detectLanguages').mockImplementation(() => new Promise(() => {}))
    try {
      const { container } = render(<ReaderApp title="Text Analyzer" />)
      expect(container.querySelector('.reader')).toHaveAttribute('lang', 'en')
      expect(screen.getByRole("heading", { level: 1 }).closest("[lang]")).toHaveAttribute("lang", "en")
      expect(screen.getByText('私は昨日、図書館で日本語の本を読んでいました。')).toHaveAttribute('lang', 'ja')
      expect(screen.getByText('花鬘')).toHaveAttribute('lang', 'ja')
      expect(screen.getByText('watashi wa sushi ga tabetai desu')).not.toHaveAttribute('lang')
      expect(screen.getByText('to remember')).not.toHaveAttribute('lang')
    } finally {
      loadCoreSpy.mockRestore()
      warmUpSpy.mockRestore()
      detectLanguagesSpy.mockRestore()
      happyDom?.setURL('about:blank')
    }
  })
})
