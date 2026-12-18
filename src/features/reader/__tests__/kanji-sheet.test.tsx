import { describe, expect, it, mock, spyOn } from 'bun:test'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { I18nProvider } from '@/lib/i18n'
import { KanjiDetails, KanjiSheet } from '../components/KanjiSheet'
import * as dictionary from '../lib/dictionary'

describe('KanjiSheet', () => {
  it('renders an accessible Radix dialog with a single Close button', () => {
    const fetcher = spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 404 }))
    try {
      render(
        <I18nProvider initialLang="en">
          <KanjiSheet open={true} char="本" onClose={mock()} onKanji={mock()} />
        </I18nProvider>,
      )

      const dialog = screen.getByRole('dialog', { name: 'Kanji 本' })
      expect(dialog).toHaveAttribute('aria-modal', 'true')
      expect(dialog).toHaveAttribute('aria-labelledby')

      const closeButtons = screen.getAllByRole('button', { name: 'Close' })
      expect(closeButtons).toHaveLength(1)
    } finally {
      cleanup()
      fetcher.mockRestore()
    }
  })

  it('moves focus inside on open, closes on Escape, and restores focus to the trigger button', async () => {
    const fetcher = spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 404 }))
    function Harness() {
      const [char, setChar] = useState<string | undefined>()
      return (
        <I18nProvider initialLang="en">
          <div>
            <button type="button" onClick={() => setChar('本')}>本</button>
            <KanjiSheet open={Boolean(char)} char={char} onClose={() => setChar(undefined)} onKanji={setChar} />
          </div>
        </I18nProvider>
      )
    }

    try {
      render(<Harness />)
      const trigger = screen.getByRole('button', { name: '本' })
      trigger.focus()
      fireEvent.click(trigger)

      const dialog = screen.getByRole('dialog', { name: 'Kanji 本' })
      expect(dialog.contains(document.activeElement)).toBe(true)

      fireEvent.keyDown(dialog, { key: 'Escape' })
      expect(screen.queryByRole('dialog')).toBeNull()
      await waitFor(() => {
        expect(document.activeElement).toBe(trigger)
      })
    } finally {
      cleanup()
      fetcher.mockRestore()
    }
  })
})

describe('KanjiDetails async example words', () => {
  it('loads example words asynchronously without calling synchronous wordsWithKanji during render, then renders warm selections immediately', async () => {
    dictionary.resetDictionary()
    dictionary.addWords([
      [['日本'], ['にほん'], [[['noun'], ['Japan'], []]], 1, 'N5'],
      [['本日'], ['ほんじつ'], [[['noun'], ['today'], []]], 1, 'N3'],
      [['学校'], ['がっこう'], [[['noun'], ['school'], []]], 1, 'N5'],
    ])

    const fetcher = spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 404 }))
    const syncSpy = spyOn(dictionary, 'wordsWithKanji')
    const asyncSpy = spyOn(dictionary, 'wordsWithKanjiAsync')

    try {
      const { rerender } = render(
        <I18nProvider initialLang="en">
          <KanjiDetails char="日" dictVersion={1} onKanji={mock()} />
        </I18nProvider>,
      )

      // Synchronous wordsWithKanji is never called during cold render.
      expect(syncSpy).toHaveBeenCalledTimes(0)
      expect(asyncSpy).toHaveBeenCalledTimes(1)

      await waitFor(() => {
        expect(screen.getByText('にほん')).toBeInTheDocument()
      })
      expect(syncSpy).toHaveBeenCalledTimes(0)

      // Once the index is warm, switching to another kanji renders its examples immediately without flicker.
      rerender(
        <I18nProvider initialLang="en">
          <KanjiDetails char="学" dictVersion={1} onKanji={mock()} />
        </I18nProvider>,
      )
      expect(screen.getByText('がっこう')).toBeInTheDocument()
      expect(screen.queryByText('にほん')).toBeNull()
      expect(syncSpy).toHaveBeenCalledTimes(0)
    } finally {
      cleanup()
      fetcher.mockRestore()
      syncSpy.mockRestore()
      asyncSpy.mockRestore()
      dictionary.resetDictionary()
    }
  })

  it('ignores stale async responses on rapid kanji switching', async () => {
    dictionary.resetDictionary()
    dictionary.addWords([
      [['日本'], ['にほん'], [[['noun'], ['Japan'], []]], 1, 'N5'],
      [['学校'], ['がっこう'], [[['noun'], ['school'], []]], 1, 'N5'],
    ])

    const fetcher = spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 404 }))
    let resolveFirst!: (words: dictionary.Word[]) => void
    let resolveSecond!: (words: dictionary.Word[]) => void
    const firstPromise = new Promise<dictionary.Word[]>((resolve) => {
      resolveFirst = resolve
    })
    const secondPromise = new Promise<dictionary.Word[]>((resolve) => {
      resolveSecond = resolve
    })

    const firstWord: dictionary.Word = {
      id: 100,
      kanji: ['日本'],
      kana: ['にほん'],
      senses: [{ pos: ['noun'], glosses: ['Japan'], notes: [] }],
      common: true,
      jlpt: 'N5',
    }
    const secondWord: dictionary.Word = {
      id: 101,
      kanji: ['学校'],
      kana: ['がっこう'],
      senses: [{ pos: ['noun'], glosses: ['school'], notes: [] }],
      common: true,
      jlpt: 'N5',
    }

    const asyncSpy = spyOn(dictionary, 'wordsWithKanjiAsync').mockImplementation((char) =>
      char === '日' ? firstPromise : secondPromise,
    )

    try {
      const { rerender } = render(
        <I18nProvider initialLang="en">
          <KanjiDetails char="日" dictVersion={1} onKanji={mock()} />
        </I18nProvider>,
      )

      // Rapidly switch to '学' before '日' resolves.
      rerender(
        <I18nProvider initialLang="en">
          <KanjiDetails char="学" dictVersion={1} onKanji={mock()} />
        </I18nProvider>,
      )

      // Resolve the newer request first, then the stale older request.
      await act(async () => {
        resolveSecond([secondWord])
        await secondPromise
      })
      expect(screen.getByText('がっこう')).toBeInTheDocument()

      await act(async () => {
        resolveFirst([firstWord])
        await firstPromise
      })
      // Stale response for '日' must not overwrite '学'.
      expect(screen.getByText('がっこう')).toBeInTheDocument()
      expect(screen.queryByText('にほん')).toBeNull()
    } finally {
      cleanup()
      fetcher.mockRestore()
      asyncSpy.mockRestore()
      dictionary.resetDictionary()
    }
  })
})
