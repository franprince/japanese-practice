import { describe, expect, it, mock, spyOn } from 'bun:test'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { I18nProvider } from '@/lib/i18n'
import { KanjiSheet } from '../components/KanjiSheet'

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
