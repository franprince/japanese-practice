import { test, expect } from '../fixtures'
import { fiveQuestionSession, finishSession } from '../fixtures/practice'
import { months, daysOfMonth } from '../../src/lib/japanese/dates'

test.describe('Dates game', () => {
    test.beforeEach(async ({ datesPage, page }) => {
        await datesPage.goto()
        await expect(page.getByRole('textbox')).toBeEditable()
    })
    test('mode selection changes the prompt and keeps the input usable', async ({ page }) => {
        for (const [label, prompt] of [['Months', 'Write the month'], ['Full Dates', 'Write the full date'], ['Days', 'Write the day']] as const) {
            await page.getByTestId('settings-trigger').click()
            const settings = page.getByRole('dialog', { name: 'Practice Settings', exact: true })
            const button = settings.getByRole('radio', { name: label, exact: true })
            await button.click()
            await settings.getByRole('button', { name: 'Save Settings', exact: true }).click()
            await expect(page.locator("main header")).toContainText(label)
            await expect(page.getByTestId('question-display')).toBeVisible()
            await expect(page.getByText(new RegExp(prompt, 'i')).first()).toBeVisible()
            await expect(page.getByRole('textbox')).toBeEditable()
            if (label === 'Days' || label === 'Full Dates') {
                await expect(page.getByRole('button', { name: 'Show Number', exact: true })).toHaveCount(0)
                await expect(page.getByRole('button', { name: 'Show Name', exact: true })).toHaveCount(0)
            }
        }
    })
    test('Enter submits an incorrect answer and advances to an editable question', async ({ page }) => {
        const input = page.getByRole('textbox')
        await input.fill('wronganswer')
        await input.press('Enter')
        await expect(page.getByText('Incorrect', { exact: true })).toBeVisible()
        await expect(input).toHaveAttribute('readonly', '')
        await expect(page.getByRole('button', { name: 'Next Date', exact: true })).toBeVisible()
        await input.press('Enter')
        await expect(input).toBeEditable()
        await expect(input).toHaveValue('')
        await expect(page.getByText('Incorrect', { exact: true })).toBeHidden()
    })
    test('month answer is correct and toggling its display preserves typed input', async ({ page }, testInfo) => {
        await page.getByTestId('settings-trigger').click()
        const settings = page.getByRole('dialog', { name: 'Practice Settings', exact: true })
        await settings.getByRole('radio', { name: 'Months', exact: true }).click()
        await settings.getByRole('button', { name: 'Save Settings', exact: true }).click()
        const input = page.getByRole('textbox')
        await input.fill('partial')
        const toggle = page.getByRole('button', { name: 'Show Number', exact: true })
        await expect(toggle).toContainText('Show Number')
        await expect(toggle).toHaveAttribute('aria-label', 'Show Number')
        await toggle.click()
        const showNameToggle = page.getByRole('button', { name: 'Show Name', exact: true })
        await expect(showNameToggle).not.toHaveAttribute('aria-pressed')
        await expect(showNameToggle).toContainText('Show Name')
        await expect(showNameToggle).toHaveAttribute('aria-label', 'Show Name')
        await expect(input).toHaveValue('partial')
        const month = Number((await page.getByTestId('question-display').textContent())?.trim())
        expect(month).toBeGreaterThanOrEqual(1)
        expect(month).toBeLessThanOrEqual(12)
        const answers = ['ichigatsu', 'nigatsu', 'sangatsu', 'shigatsu', 'gogatsu', 'rokugatsu', 'shichigatsu', 'hachigatsu', 'kugatsu', 'juugatsu', 'juuichigatsu', 'juunigatsu']
        await input.fill(answers[month - 1]!)
        await page.getByRole('button', { name: 'Check', exact: true }).click()
        await expect(page.getByText('Correct!', { exact: true })).toBeVisible()
        await testInfo.attach('month-display-toggle', { body: await page.screenshot(), contentType: 'image/png' })
    })
    test('completes exactly five answers and restarts the session', async ({ page }) => {
        await fiveQuestionSession(page)
        await finishSession(page, async () => {
            await page.getByRole('textbox').fill('wronganswer')
            await page.getByRole('textbox').press('Enter')
        }, 'Next Date')
        await expect(page.getByRole('textbox')).toBeEditable()
    })
    test('accepts the spaced romaji form of a full date', async ({ page }) => {
        await page.getByTestId('settings-trigger').click()
        const settings = page.getByRole('dialog', { name: 'Practice Settings', exact: true })
        await settings.getByRole('radio', { name: 'Full Dates', exact: true }).click()
        await settings.getByRole('button', { name: 'Save Settings', exact: true }).click()
        const englishMonths = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
        await expect(page.getByTestId('question-display')).toHaveText(/^(January|February|March|April|May|June|July|August|September|October|November|December) \d+$/)
        const [monthName, dayText] = (await page.getByTestId('question-display').textContent())!.trim().split(' ')
        const month = englishMonths.indexOf(monthName!) + 1
        const day = Number(dayText)
        const romaji = `${months[month]!.romaji} ${daysOfMonth[day]!.romaji}`
        await page.getByRole('textbox').fill(romaji)
        await page.getByRole('button', { name: 'Check', exact: true }).click()
        await expect(page.getByText('Correct!', { exact: true })).toBeVisible()
        await expect(page.getByRole('status').filter({ hasText: 'Correct!' })).toContainText(romaji)
        await expect(page.getByTestId('stats-display').locator('.tabular-nums').first()).toHaveText('10')
    })
})
