import type { ReactElement } from 'react'
import { afterEach, describe, expect, it, spyOn } from 'bun:test'
import { act, cleanup, fireEvent, render as mount, screen } from '@testing-library/react'
import { I18nProvider } from '@/lib/i18n'
import { KanjiDetails } from '../components/KanjiDetails'
import * as dictionary from '../lib/dictionary'

const SAMPLE_STROKES = [
  'M31.5,24.5c0.44,1,0.88,1.5,0.88,2.83c0,1.33-0.29,39.5,0,40.83',
  'M33.1,26.15c2.48-0.17,21.37-2.42,23.64-2.62c1.89-0.17,3.1,1.85,2.95,2.83c-0.3,2-0.58,39.17-0.58,40.17',
  'M33.54,45.65c3.35,0,21.52-1.92,25.31-1.92',
  'M33.1,65.9c6.83-0.71,18.23-1.67,25.75-1.67',
]

const render = (node: ReactElement) => mount(<I18nProvider initialLang="en">{node}</I18nProvider>)

afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe('KanjiDetails StrokeOrder accessibility', () => {
  it('exposes the stroke order SVG with role="img", localized aria-label, and aria-hidden geometry', async () => {
    const strokesSpy = spyOn(dictionary, 'getStrokes').mockResolvedValue(SAMPLE_STROKES)
    try {
      render(<KanjiDetails char="日" onKanji={() => {}} />)

      const svg = await screen.findByRole('img', { name: 'Stroke order of 日' })
      expect(svg.tagName.toLowerCase()).toBe('svg')
      expect(screen.getByRole('img', { name: 'Stroke order of 日' })).toBe(svg)

      const geometryGroup = svg.querySelector(':scope > g')
      expect(geometryGroup).not.toBeNull()
      expect(geometryGroup).toHaveAttribute('aria-hidden', 'true')
    } finally {
      strokesSpy.mockRestore()
    }
  })

  it('preserves role="img" and accessible name after clicking the replay button', async () => {
    const strokesSpy = spyOn(dictionary, 'getStrokes').mockResolvedValue(SAMPLE_STROKES)
    try {
      render(<KanjiDetails char="日" onKanji={() => {}} />)

      const svg = await screen.findByRole('img', { name: 'Stroke order of 日' })
      const initialAnimGroup = svg.querySelector('.stroke-anim')
      expect(initialAnimGroup).not.toBeNull()

      fireEvent.click(screen.getByRole('button', { name: 'Replay stroke order' }))

      const updatedSvg = screen.getByRole('img', { name: 'Stroke order of 日' })
      expect(updatedSvg).toBe(svg)
      expect(updatedSvg.querySelector(':scope > g')).toHaveAttribute('aria-hidden', 'true')
      expect(updatedSvg.querySelector('.stroke-anim')).not.toBe(initialAnimGroup)
    } finally {
      strokesSpy.mockRestore()
    }
  })

  it('does not render an img role when getStrokes returns undefined', async () => {
    const strokesSpy = spyOn(dictionary, 'getStrokes').mockResolvedValue(undefined)
    try {
      let container!: HTMLElement
      await act(async () => {
        ;({ container } = render(<KanjiDetails char="日" onKanji={() => {}} />))
      })

      expect(screen.queryByRole('img')).toBeNull()
      const fallback = container.querySelector('.font-hand.text-8xl')
      expect(fallback).not.toBeNull()
      expect(fallback?.textContent).toBe('日')
    } finally {
      strokesSpy.mockRestore()
    }
  })
})
