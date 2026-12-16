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

    test('home page tags practice notebook as English and only Japanese examples as Japanese', async ({ page }) => {
        await page.goto('/')
        await expect(page.locator('html')).toHaveAttribute('lang', 'es')
        await expect(page.getByText('practice notebook')).toHaveAttribute('lang', 'en')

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

    test('analyzer sets lang="en" on .reader and lang="ja" only on Japanese chips', async ({ page }) => {
        await page.goto('/analyzer')
        const reader = page.locator('.reader')
        await expect(reader).toBeVisible()
        await expect(reader).toHaveAttribute('lang', 'en')
        await expect(reader.getByText('私は昨日、図書館で日本語の本を読んでいました。')).toHaveAttribute('lang', 'ja')
        await expect(reader.getByText('花鬘')).toHaveAttribute('lang', 'ja')
        await expect(reader.getByText('watashi wa sushi ga tabetai desu')).not.toHaveAttribute('lang', 'ja')
        await expect(reader.getByText('to remember')).not.toHaveAttribute('lang', 'ja')
    })
})
