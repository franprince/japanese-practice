import { test, expect } from '../fixtures'
import en from '../../src/locales/en.json'
import es from '../../src/locales/es.json'

test.describe('Home Page', () => {
    test('should display the hero section with title', async ({ homePage }) => {
        await homePage.goto()

        const title = await homePage.getTitle()
        expect(title).toContain(en['practice.homeHeadline'])
    })

    test('should display all 4 game cards', async ({ homePage }) => {
        await homePage.goto()

        const gameCards = await homePage.getGameCards()
        expect(gameCards).toHaveLength(4)
    })

    test('should navigate to words game when clicking words card', async ({ homePage, page }) => {
        await homePage.goto()
        await homePage.clickGameCard('words')

        await expect(page).toHaveURL('/words')
    })

    test('switches language and preserves the selection on reload', async ({ homePage, page }) => {
        await homePage.goto()

        await expect(page.locator('html')).toHaveAttribute('lang', 'en')
        await expect(page.locator('a[href="/numbers"]')).toContainText(en['games.numbers.title'])
        await homePage.switchLanguage('ES')
        await expect(page.locator('html')).toHaveAttribute('lang', 'es')
        await expect(page.locator('a[href="/numbers"]')).toContainText(es['games.numbers.title'])
        await page.reload()
        await expect(page.locator('html')).toHaveAttribute('lang', 'es')
        await expect(page.locator('a[href="/numbers"]')).toContainText(es['games.numbers.title'])
    })
})


test('hydrates saved language and theme, then persists a theme selection on reload', async ({ page }) => {
    await page.addInitScript(() => {
        if (!sessionStorage.getItem('lifecycle-preferences')) {
            localStorage.setItem('kana-words-lang', 'en')
            localStorage.setItem('theme', 'mint')
            sessionStorage.setItem('lifecycle-preferences', 'set')
        }
    })
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'mint')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await page.getByRole('button', { name: en['a11y.themeTrigger'].replace('{theme}', en['themes.mint.label']), exact: true }).click()
    await page.getByRole('button', { name: new RegExp(en['themes.ocean.label']) }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'ocean')
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'ocean')
    expect(await page.evaluate(() => localStorage.getItem('theme'))).toBe('ocean')
})
