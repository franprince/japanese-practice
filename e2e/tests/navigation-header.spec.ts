import { test, expect } from '../fixtures'
import en from '../../src/locales/en.json'
import es from '../../src/locales/es.json'
import ja from '../../src/locales/ja.json'

const INNER_ROUTES = [
    { href: '/words', label: en['nav.romaji'], subtitle: en['tip'] },
    { href: '/numbers', label: en['nav.numbers'], subtitle: en['numbersSubtitle'] },
    { href: '/kanji', label: en['nav.kanji'], subtitle: en['kanjiSubtitle'] },
    { href: '/dates', label: en['nav.dates'], subtitle: en['datesSubtitle'] },
    { href: '/analyzer', label: en['nav.analyzer'], subtitle: null },
] as const

test.describe('Header module navigation, theme trigger, and stacked subtitles', () => {
    test('renders Home + 5 module tabs with aria-current and navigates in one click', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 })
        await page.goto('/words')

        const nav = page.getByRole('navigation', { name: en['nav.modules'] })
        await expect(page.getByRole('link', { name: en['home'], exact: true })).toHaveAttribute('href', '/')

        for (const route of INNER_ROUTES) {
            await expect(nav.getByRole('link', { name: route.label, exact: true })).toHaveAttribute('href', route.href)
        }
        await expect(nav.getByRole('link', { name: en['nav.romaji'], exact: true })).toHaveAttribute('aria-current', 'page')

        // One-click navigation from /words -> /kanji -> /analyzer -> /dates -> /numbers
        for (const target of ['/kanji', '/analyzer', '/dates', '/numbers'] as const) {
            const item = INNER_ROUTES.find(r => r.href === target)!
            await nav.getByRole('link', { name: item.label, exact: true }).click()
            await expect(page).toHaveURL(target)
            await expect(nav.getByRole('link', { name: item.label, exact: true })).toHaveAttribute('aria-current', 'page')
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
        }
    })

    test('renders both configuration pill and subtitle on all four practice routes', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 })
        for (const route of INNER_ROUTES.filter(r => r.subtitle !== null)) {
            await page.goto(route.href)
            await expect(page.locator('.config-tag')).toBeVisible()
            await expect(page.getByText(route.subtitle!, { exact: true })).toBeVisible()
        }
    })

    test('shows localized theme prefix and active theme label across en, es, and ja', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 })
        await page.goto('/words')

        await expect(page.getByRole('button', { name: `${en['themes.prefix']}: ${en['themes.notebook.label']}`, exact: true })).toBeVisible()

        await page.getByRole('radio', { name: en['languages.es'], exact: true }).click()
        await expect(page.getByRole('button', { name: `${es['themes.prefix']}: ${es['themes.notebook.label']}`, exact: true })).toBeVisible()

        await page.getByRole('radio', { name: es['languages.ja'], exact: true }).click()
        await expect(page.getByRole('button', { name: `${ja['themes.prefix']}: ${ja['themes.notebook.label']}`, exact: true })).toBeVisible()
    })

    test('fits mobile 390x844 viewport without horizontal overflow', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 })
        for (const route of INNER_ROUTES) {
            await page.goto(route.href)
            await expect(page.getByRole('navigation', { name: en['nav.modules'] })).toBeVisible()
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
        }
    })

    test('tabs through SiteHeader in monotonically non-decreasing visual row order below 1024px', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 })
        await page.goto('/words')
        await expect(page.locator('#word-answer')).toBeVisible()

        const hasOrderClass = await page.evaluate(() => {
            const header = document.querySelector('header.site-header')
            if (!header) return true
            return Array.from(header.querySelectorAll('*')).some((el) =>
                /\b(?:[a-z]+:)?order-\d+\b/.test(el.getAttribute('class') ?? ''),
            )
        })
        expect(hasOrderClass).toBe(false)

        // First Tab hits SkipLink, then subsequent Tabs traverse SiteHeader controls
        await page.keyboard.press('Tab')
        await expect(page.locator('a[href="#main-content"]')).toBeFocused()

        const visited: Array<{ text: string; top: number; left: number }> = []
        for (let i = 0; i < 12; i++) {
            await page.keyboard.press('Tab')
            const info = await page.evaluate(() => {
                const el = document.activeElement as HTMLElement | null
                const header = document.querySelector('header.site-header')
                if (!el || !header || !header.contains(el)) return null
                const rect = el.getBoundingClientRect()
                return {
                    text: (el.getAttribute('aria-label') || el.textContent || '').trim(),
                    top: Math.round(rect.top),
                    left: Math.round(rect.left),
                }
            })
            if (!info) break
            visited.push(info)
        }

        // Expect Home + 5 module links + ThemeSwitcher + active LanguageSwitcher radio
        expect(visited.length).toBeGreaterThanOrEqual(8)
        expect(visited[0]!.text).toBe(en['home'])
        for (let i = 1; i < visited.length; i++) {
            const prev = visited[i - 1]!
            const curr = visited[i]!
            // Monotonically non-decreasing visual row order (allow 2px subpixel tolerance)
            expect(curr.top, `Tab ${i} (${curr.text}) should not jump above ${prev.text}`).toBeGreaterThanOrEqual(prev.top - 2)
        }
    })
})
