import { test, expect } from '../fixtures'

const PRACTICE_ROUTES = [
    {
        path: '/kanji',
        kicker: '漢字の練習',
        storageKey: 'practice-settings-kanji-v1',
        customSettings: { version: 1, playMode: 'infinite', targetCount: 20, difficulty: 'medium' },
        expectedConfigAfterHydration: /N5–N3/,
    },
    {
        path: '/words',
        kicker: 'ローマ字の練習',
        storageKey: 'practice-settings-words-v1',
        customSettings: { version: 1, playMode: 'infinite', targetCount: 15, mode: 'katakana', gameType: 'guess', filter: null },
        expectedConfigAfterHydration: /Katakana/,
    },
    {
        path: '/numbers',
        kicker: '数字の練習',
        storageKey: 'practice-settings-numbers-v1',
        customSettings: { version: 1, playMode: 'infinite', targetCount: 20, difficulty: 'medium', mode: 'kanjiToArabic' },
        expectedConfigAfterHydration: /Medium \(1-99\) · 漢 → 123/,
    },
    {
        path: '/dates',
        kicker: '日付の練習',
        storageKey: 'practice-settings-dates-v1',
        customSettings: { version: 1, playMode: 'infinite', targetCount: 20, mode: 'months' },
        expectedConfigAfterHydration: /Months|Meses|月/,
    },
]

test.describe('Prerendered SSR HTML', () => {
    for (const { path, kicker } of PRACTICE_ROUTES) {
        test(`${path} prerenders real h1, chrome, and interactive quiz controls without skeleton gating`, async ({ request }) => {
            const response = await request.get(path)
            expect(response.ok()).toBe(true)
            const html = await response.text()

            expect(html).toMatch(/<header[^>]*class="[^"]*site-header/i)
            expect(html).toMatch(/<h1[\s>]/i)
            expect(html).toContain(kicker)

            const mainMatch = html.match(/<main\b[^>]*>[\s\S]*?<\/main>/i)
            expect(mainMatch).not.toBeNull()
            const mainHtml = mainMatch![0]

            expect(mainHtml).toMatch(/class="[^"]*config-tag/i)
            expect(mainHtml).toContain('data-testid="settings-trigger"')
            expect(mainHtml).toContain('data-testid="session-progress"')
            expect(mainHtml).toContain('data-testid="stats-display"')
            expect(mainHtml).toMatch(/<(?:button|input)\b/i)

            expect(mainHtml).not.toMatch(/animate-pulse/i)
            expect(mainHtml).not.toMatch(/aria-busy="true"/i)
            expect(mainHtml).not.toContain('Cargando...')
            expect(mainHtml).not.toMatch(/<main[^>]*role="status"/i)
        })
    }

    for (const { path, storageKey, customSettings, expectedConfigAfterHydration } of PRACTICE_ROUTES) {
        test(`${path} hydrates cleanly with empty and populated localStorage without hydration errors`, async ({ page }) => {
            // 1. Empty localStorage (browserChecks fixture asserts zero pageerror and zero hydration errors)
            await page.goto(path)
            await expect(page.locator('h1')).toBeVisible()
            await expect(page.getByTestId('settings-trigger')).toBeVisible()
            await expect(page.getByTestId('session-progress')).toBeVisible()
            await expect(page.getByTestId('stats-display')).toBeVisible()

            // 2. Populated custom localStorage
            await page.addInitScript(
                ({ key, value }) => {
                    localStorage.setItem(key, JSON.stringify(value))
                },
                { key: storageKey, value: customSettings },
            )
            await page.goto(path)
            await expect(page.locator('.config-tag')).toHaveText(expectedConfigAfterHydration)
        })
    }

    test('/kanji prerenders one question, redraws it at hydration and loads N5 in the background', async ({ page, request }) => {
        const html = await (await request.get('/kanji')).text()
        const serverChar = html.match(/data-testid="question-display"[^>]*>(?:<span[^>]*>)?([^<]+)</)?.[1]
        expect(serverChar).toBeTruthy()

        let releaseFetch!: () => void
        const fetchGate = new Promise<void>(resolve => {
            releaseFetch = resolve
        })
        let n5Requests = 0
        await page.route('**/kanji-n5.json', async route => {
            n5Requests += 1
            await fetchGate
            await route.continue()
        })

        await page.goto('/kanji')
        await expect(page.locator('#main-content[data-hydrated]')).toBeAttached()
        await expect(page.locator('#kanji-options button')).toHaveCount(3)
        const hydratedChar = (await page.getByTestId('question-display').textContent())?.trim()
        expect(hydratedChar).toBeTruthy()
        expect(hydratedChar).not.toBe(serverChar)
        await expect.poll(() => n5Requests).toBe(1)

        releaseFetch()
        await page.waitForLoadState('networkidle')
        await expect(page.getByTestId('question-display')).toHaveText(hydratedChar!)
    })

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
