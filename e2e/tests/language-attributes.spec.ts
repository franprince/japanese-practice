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

    test('home page tags only Japanese examples as Japanese', async ({ page }) => {
        await page.goto('/')
        await expect(page.locator('html')).toHaveAttribute('lang', 'es')
        await expect(page.getByText('cuaderno de práctica').first()).toBeAttached()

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

    test('numbers page tags 漢 with lang="ja" in config tag and mode buttons with zero unmarked Japanese nodes', async ({ page }) => {
        await page.goto('/numbers')
        const configTag = page.locator('.config-tag')
        await expect(configTag).toBeVisible()
        await expect(configTag.locator('span[lang="ja"]')).toHaveText('漢')

        await page.getByRole('button', { name: /Ajustes/i }).click()
        const arabicToKanjiBtn = page.getByRole('button', { name: '123 → 漢' })
        const kanjiToArabicBtn = page.getByRole('button', { name: '漢 → 123' })
        await expect(arabicToKanjiBtn.locator('span[lang="ja"]')).toHaveText('漢')
        await expect(kanjiToArabicBtn.locator('span[lang="ja"]')).toHaveText('漢')

        const unmarkedJapanese = await page.evaluate(() => {
            const jpRegex = /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]/
            const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
            const violations: string[] = []
            let node: Node | null
            while ((node = walker.nextNode())) {
                const text = node.textContent?.trim() ?? ''
                if (!text || !jpRegex.test(text)) continue
                const el = node.parentElement
                if (!el || el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.closest('[aria-hidden="true"]')) continue
                const langHost = el.closest('[lang]')
                if (langHost?.getAttribute('lang') !== 'ja') {
                    violations.push(`${el.tagName}.${el.className}: ${text}`)
                }
            }
            return violations
        })
        expect(unmarkedJapanese).toEqual([])
    })

    test('analyzer sets lang="es" on .reader and lang="ja" only on Japanese chips', async ({ page }) => {
        await page.goto('/analyzer')
        const reader = page.locator('.reader')
        await expect(reader).toBeVisible()
        await expect(reader).toHaveAttribute('lang', 'es')
        await expect(reader.getByText('私は昨日、図書館で日本語の本を読んでいました。')).toHaveAttribute('lang', 'ja')
        await expect(reader.getByText('花鬘')).toHaveAttribute('lang', 'ja')
        await expect(reader.getByText('watashi wa sushi ga tabetai desu')).not.toHaveAttribute('lang', 'ja')
        await expect(reader.getByText('to remember (inglés)')).not.toHaveAttribute('lang', 'ja')
    })
})
