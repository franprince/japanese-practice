import { test, expect } from '../fixtures'
import en from '../../src/locales/en.json'
import es from '../../src/locales/es.json'
import ja from '../../src/locales/ja.json'

const INNER_ROUTES = [
    { href: '/words', label: en['nav.romaji'], subtitle: en['tipTyping'] },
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
})
