import { test, expect } from '../fixtures'

const PRACTICE_ROUTES = [
    { path: '/kanji', kicker: '漢字の練習' },
    { path: '/words', kicker: 'ローマ字の練習' },
    { path: '/numbers', kicker: '数字の練習' },
    { path: '/dates', kicker: '日付の練習' },
]

test.describe('Prerendered SSR HTML', () => {
    for (const { path, kicker } of PRACTICE_ROUTES) {
        test(`${path} prerenders real h1 and page chrome without full-page skeleton gating`, async ({ request }) => {
            const response = await request.get(path)
            expect(response.ok()).toBe(true)
            const html = await response.text()

            expect(html).toMatch(/<header[^>]*class="[^"]*site-header/i)
            expect(html).toMatch(/<h1[\s>]/i)
            expect(html).toContain(kicker)

            const mainMatch = html.match(/<main[^>]*>/i)
            expect(mainMatch).not.toBeNull()
            expect(mainMatch![0]).not.toMatch(/aria-busy="true"/i)
            expect(mainMatch![0]).not.toMatch(/role="status"/i)
        })
    }

    test('/analyzer prerenders ReaderApp workspace without ReaderSkeleton gating', async ({ request }) => {
        const response = await request.get('/analyzer')
        expect(response.ok()).toBe(true)
        const html = await response.text()

        expect(html).toMatch(/<h1[\s>]/i)
        expect(html).toContain('ルビ · 読む')
        expect(html).toMatch(/role="radiogroup"/i)
        expect(html).toMatch(/<textarea[\s>]/i)
        expect(html).toContain('JMdict')

        const mainMatch = html.match(/<main[^>]*>/i)
        expect(mainMatch).not.toBeNull()
        expect(mainMatch![0]).not.toMatch(/aria-busy="true"/i)
        expect(html).not.toMatch(/role="status"[^>]*aria-busy="true"/i)
    })
})
