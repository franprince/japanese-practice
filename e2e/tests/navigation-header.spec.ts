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

        await page.getByRole('radio', { name: `ES (${en['languages.es']})`, exact: true }).click()
        await expect(page.getByRole('button', { name: `${es['themes.prefix']}: ${es['themes.notebook.label']}`, exact: true })).toBeVisible()

        await page.getByRole('radio', { name: `JA (${es['languages.ja']})`, exact: true }).click()
        await expect(page.getByRole('button', { name: `${ja['themes.prefix']}: ${ja['themes.notebook.label']}`, exact: true })).toBeVisible()
    })

    test('fits mobile 360x800, 375x812, and 390x844 viewports without nav overflow in es, en, and ja', async ({ page }) => {
        const viewports = [
            { width: 360, height: 800 },
            { width: 375, height: 812 },
            { width: 390, height: 844 },
        ] as const
        const locales = [
            { code: 'es', dict: es, lastLabel: es['nav.analyzer'] },
            { code: 'en', dict: en, lastLabel: en['nav.analyzer'] },
            { code: 'ja', dict: ja, lastLabel: ja['nav.analyzer'] },
        ] as const

        for (const locale of locales) {
            await page.addInitScript(lang => {
                localStorage.setItem('kana-words-lang', lang)
            }, locale.code)

            for (const viewport of viewports) {
                await page.setViewportSize(viewport)
                for (const route of INNER_ROUTES) {
                    await page.goto(route.href)
                    const nav = page.getByRole('navigation', { name: locale.dict['nav.modules'] })
                    await expect(nav).toBeVisible()

                    const metrics = await nav.evaluate(el => ({
                        scrollWidth: el.scrollWidth,
                        clientWidth: el.clientWidth,
                        navRight: el.getBoundingClientRect().right,
                        docFits: document.documentElement.scrollWidth <= innerWidth,
                    }))
                    expect(metrics.docFits).toBe(true)
                    expect(metrics.scrollWidth).toBe(metrics.clientWidth)

                    const lastTab = nav.getByRole('link', { name: locale.lastLabel, exact: true })
                    const lastBox = await lastTab.boundingBox()
                    expect(lastBox).not.toBeNull()
                    expect(lastBox!.height).toBeGreaterThanOrEqual(44)
                    expect(lastBox!.x + lastBox!.width).toBeLessThanOrEqual(metrics.navRight + 1)

                    await expect(page.locator('[data-scroll-fade="left"]')).toHaveCount(0)
                    await expect(page.locator('[data-scroll-fade="right"]')).toHaveCount(0)
                }
            }
        }
    })

    test('renders dynamic edge fades and scrolls active tab into view when narrow viewport overflows', async ({ page }) => {
        await page.addInitScript(() => {
            localStorage.setItem('kana-words-lang', 'es')
        })
        await page.setViewportSize({ width: 320, height: 640 })
        await page.goto('/words')

        const nav = page.getByRole('navigation', { name: es['nav.modules'] })
        await expect(nav).toBeVisible()

        // Force overflow check at 320px (with slight font scale if needed, though 320px es already overflows)
        const hasOverflow = await nav.evaluate(el => el.scrollWidth > el.clientWidth + 1)
        expect(hasOverflow).toBe(true)

        // Initially at scrollLeft=0: right fade visible, left fade hidden
        await expect(page.locator('[data-scroll-fade="right"]')).toBeVisible()
        await expect(page.locator('[data-scroll-fade="left"]')).toHaveCount(0)

        // Scroll to the end: left fade visible, right fade hidden
        await nav.evaluate(el => {
            el.scrollLeft = el.scrollWidth - el.clientWidth
            el.dispatchEvent(new Event('scroll'))
        })
        await expect(page.locator('[data-scroll-fade="left"]')).toBeVisible()
        await expect(page.locator('[data-scroll-fade="right"]')).toHaveCount(0)

        // Navigating to /analyzer scrolls the active tab into full view
        await page.goto('/analyzer')
        const analyzerNav = page.getByRole('navigation', { name: es['nav.modules'] })
        const analyzerTab = analyzerNav.getByRole('link', { name: es['nav.analyzer'], exact: true })
        await expect(analyzerTab).toHaveAttribute('aria-current', 'page')
        await expect.poll(async () => {
            return analyzerNav.evaluate(el => {
                const active = el.querySelector<HTMLElement>('[aria-current="page"]')
                if (!active) return false
                const navRect = el.getBoundingClientRect()
                const activeRect = active.getBoundingClientRect()
                return activeRect.left >= navRect.left - 1 && activeRect.right <= navRect.right + 1
            })
        }).toBe(true)
    })
})
