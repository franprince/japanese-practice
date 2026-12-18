import { test, expect } from '../fixtures'
import en from '../../src/locales/en.json'
import es from '../../src/locales/es.json'
import ja from '../../src/locales/ja.json'

test.describe('Error and 404 routes', () => {
    test('returns HTTP 404 with notebook theme, localized copy, and home navigation', async ({ page }) => {
        const response = await page.goto('/this-route-does-not-exist')
        expect(response?.status()).toBe(404)

        await expect(page.locator('html')).toHaveAttribute('data-theme', 'notebook')
        await expect(page.locator('header.site-header')).toBeVisible()
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(en['notFound.title'])
        await expect(page.getByText(en['notFound.description'])).toBeVisible()

        const homeLink = page.getByRole('link', { name: en['error.backHome'] })
        await expect(homeLink).toBeVisible()

        // Switch language to Spanish and verify localized 404 copy
        await page.getByRole('radio', { name: `ES (${en['languages.es']})`, exact: true }).click()
        await expect(page.locator('html')).toHaveAttribute('lang', 'es')
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(es['notFound.title'])
        await expect(page.getByText(es['notFound.description'])).toBeVisible()

        // Switch language to Japanese and verify localized 404 copy
        await page.getByRole('radio', { name: `JA (${es['languages.ja']})`, exact: true }).click()
        await expect(page.locator('html')).toHaveAttribute('lang', 'ja')
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(ja['notFound.title'])
        await expect(page.getByText(ja['notFound.description'])).toBeVisible()

        // Navigate back to home via the primary recovery action
        await page.getByRole('link', { name: ja['error.backHome'] }).click()
        await expect(page).toHaveURL('/')
        await expect(page.getByRole('heading', { level: 1 })).toContainText(ja['practice.homeHeadline'])
    })
})
