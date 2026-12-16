import { test, expect } from '@playwright/test'

test.describe('Language attributes (WCAG 3.1.1 & 3.1.2)', () => {
    for (const route of ['/', '/words', '/numbers', '/kanji', '/dates', '/analyzer']) {
        test(`SSR HTML for ${route} declares <html lang="es">`, async ({ request }) => {
            const response = await request.get(route)
            expect(response.ok()).toBe(true)
            const html = await response.text()
            expect(html).toMatch(/<html[^>]*\blang="es"/)
        })
    }

    test('home page declares Spanish lang and tags only Japanese examples as Japanese', async ({ page }) => {
        await page.goto('/')
        await expect(page.locator('html')).toHaveAttribute('lang', 'es')

        for (const jp of ['ねこ', '二十四', '水', 'みず', '月曜日']) {
            await expect(page.locator('[data-testid="game-selector"]').getByText(jp, { exact: true })).toHaveAttribute('lang', 'ja')
        }
        for (const nonJp of ['24', 'neko', 'getsuyoubi']) {
            await expect(page.locator('[data-testid="game-selector"]').getByText(nonJp, { exact: true })).not.toHaveAttribute('lang', 'ja')
        }
    })

    test('dates page omits lang="ja" on Spanish prompts', async ({ page }) => {
        await page.goto('/dates')
        const prompt = page.getByTestId('question-display')
        await expect(prompt).toBeVisible()
        await expect(prompt).not.toHaveAttribute('lang', 'ja')
    })

    test('analyzer inherits page lang on .reader and tags only Japanese chips with lang="ja"', async ({ page }) => {
        await page.goto('/analyzer')
        await expect(page.locator('html')).toHaveAttribute('lang', 'es')
        const reader = page.locator('.reader')
        await expect(reader).toBeVisible()
        await expect(reader).not.toHaveAttribute('lang', 'en')
        await expect(reader.getByText('私は昨日、図書館で日本語の本を読んでいました。')).toHaveAttribute('lang', 'ja')
        await expect(reader.getByText('花鬘')).toHaveAttribute('lang', 'ja')
        await expect(reader.getByText('watashi wa sushi ga tabetai desu')).not.toHaveAttribute('lang', 'ja')
    })
})
