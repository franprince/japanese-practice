import { test, expect } from '../fixtures'
import { fiveQuestionSession, kanji } from '../fixtures/practice'
import { fixtureManifest } from '../../src/test/wordset-fixture'
import type { WordSets } from '../../src/types/api'

const richWordset: WordSets = {
    version: 1,
    hiraganaWords: [
        { kana: 'あいうえお', romaji: 'aiueo', type: 'hiragana', groups: ['h1'] },
        { kana: 'かきくけこ', romaji: 'kakikukeko', type: 'hiragana', groups: ['h2'] },
        { kana: 'さしすせそ', romaji: 'sashisuseso', type: 'hiragana', groups: ['h3'] },
    ],
    katakanaWords: [],
    bothForms: [],
}

test.describe('Keyboard focus handoff across practice routes', () => {
    test('first Tab focuses SkipLink and Enter activates #main-content on all six routes', async ({ page }) => {
        await page.route('**/wordsets/manifest.json', route => route.fulfill({ json: fixtureManifest(richWordset) }))
        await page.route('**/wordsets/*-*.json', route => route.fulfill({ json: richWordset }))
        await page.route('**/data/kanji/n5.json', route => route.fulfill({ json: kanji }))

        for (const route of ['/', '/words', '/kanji', '/numbers', '/dates', '/analyzer'] as const) {
            await page.goto(route)
            if (route === '/words') await expect(page.locator('#word-answer')).toBeVisible()
            if (route === '/dates') await expect(page.locator('#date-answer')).toBeVisible()
            if (route === '/kanji') await expect(page.getByTestId('question-display')).toBeVisible()
            if (route === '/numbers') await expect(page.getByTestId('question-display')).toBeVisible()
            if (route === '/analyzer') await expect(page.getByRole('textbox', { name: 'Text to read' })).toBeVisible()

            await page.keyboard.press('Tab')
            const skipLink = page.locator('a[href="#main-content"]')
            await expect(skipLink, `${route} first Tab should focus SkipLink`).toBeFocused()

            await page.keyboard.press('Enter')
            const active = await page.evaluate(() => ({
                tag: document.activeElement?.tagName,
                id: document.activeElement?.id,
            }))
            expect(active, `${route} Enter on SkipLink should focus MAIN#main-content`).toEqual({
                tag: 'MAIN',
                id: 'main-content',
            })
        }
    })

    test('/dates returns focus to input on Skip and does not steal focus when changing settings', async ({ page }) => {
        await page.goto('/dates')
        const input = page.locator('#date-answer')
        await expect(input).toBeVisible()

        // Pressing Skip from inside the card returns focus to #date-answer
        const skipBtn = page.getByRole('button', { name: 'Skip', exact: true })
        await skipBtn.focus()
        await page.keyboard.press('Enter')
        await expect(input).toBeFocused()

        // Opening Practice Settings and saving a mode change must not steal focus into #date-answer
        const settingsTrigger = page.getByTestId('settings-trigger')
        await settingsTrigger.click()
        const dialog = page.getByRole('dialog', { name: 'Practice Settings', exact: true })
        await expect(dialog).toBeVisible()
        await dialog.getByRole('radio', { name: 'Months', exact: true }).click()
        await dialog.getByRole('button', { name: 'Save Settings', exact: true }).click()
        await expect(dialog).toBeHidden()
        await expect(input).not.toBeFocused()
    })

    test('/numbers keeps focus on Next, first keypad button, and summary heading', async ({ page }) => {
        await page.goto('/numbers')
        await expect(page.getByTestId('question-display')).toBeVisible()
        await fiveQuestionSession(page)
        // The settings dialog restores focus to its trigger asynchronously after closing; wait for that
        // handoff so it cannot steal focus from the keypad and turn the next Enter into a dialog reopen.
        await expect(page.getByTestId('settings-trigger')).toBeFocused()

        // Round 1: answer via keypad + Check button -> focus moves to Next Number
        const firstKey = page.locator('#number-pad button').first()
        await firstKey.focus()
        await page.keyboard.press('Enter')
        const checkBtn = page.getByRole('button', { name: 'Check', exact: true })
        await expect(checkBtn).toBeEnabled()
        for (const key of ["Backspace", "Escape"]) {
            await page.keyboard.press(key)
            await expect(checkBtn).toBeDisabled()
            await firstKey.press("Enter")
            await expect(checkBtn).toBeEnabled()
        }
        await checkBtn.focus()
        await page.keyboard.press('Enter')

        const nextBtn = page.getByRole('button', { name: 'Next Number', exact: true })
        await expect(nextBtn).toBeVisible()
        await expect(nextBtn).toBeFocused()

        // Advance via keyboard Enter -> focus returns to first enabled keypad button
        await page.keyboard.press('Enter')
        await expect(nextBtn).toBeHidden()
        await expect(page.locator('#number-pad button').first()).toBeFocused()

        // Round 2: Skip via keyboard -> focus does not drop to BODY
        const skipBtn = page.getByRole('button', { name: 'Skip', exact: true })
        await skipBtn.focus()
        await page.keyboard.press('Enter')
        const activeTagAfterSkip = await page.evaluate(() => document.activeElement?.tagName)
        expect(activeTagAfterSkip).not.toBe('BODY')

        // Finish remaining 3 rounds
        for (let i = 0; i < 3; i++) {
            await page.locator('#number-pad button').first().click()
            await page.getByRole('button', { name: 'Check', exact: true }).click()
            if (i < 2) {
                await expect(nextBtn).toBeFocused()
                await page.keyboard.press('Enter')
                await expect(page.locator('#number-pad button').first()).toBeFocused()
            }
        }

        // Session completion: focus moves to SessionSummaryCard h2
        const summaryHeading = page.getByRole('heading', { level: 2, name: 'Session complete', exact: true })
        await expect(summaryHeading).toBeVisible()
        await expect(summaryHeading).toBeFocused()

        // Restart session -> focus returns to first enabled keypad button
        const restartBtn = page.getByRole('button', { name: 'Restart session', exact: true })
        await restartBtn.focus()
        await page.keyboard.press('Enter')
        await expect(summaryHeading).toBeHidden()
        await expect(page.locator('#number-pad button').first()).toBeFocused()
    })

    test('/words hands focus across submit, skip, next, completion, and scrollable missed chars table', async ({ page, wordsPage }) => {
        await page.route('**/wordsets/manifest.json', route => route.fulfill({ json: fixtureManifest(richWordset) }))
        await page.route('**/wordsets/*-*.json', route => route.fulfill({ json: richWordset }))

        await wordsPage.goto()
        await fiveQuestionSession(page)

        const input = page.locator('#word-answer')
        const nextBtn = page.getByRole('button', { name: 'Next Word', exact: true })

        // Round 1: submit wrong answer via Enter -> focus moves to Next Word
        await input.fill('zzzzz')
        await input.press('Enter')
        await expect(nextBtn).toBeVisible()
        await expect(nextBtn).toBeFocused()

        // Advance via Enter on Next Word -> focus returns to #word-answer
        await page.keyboard.press('Enter')
        await expect(nextBtn).toBeHidden()
        await expect(input).toBeEditable()
        await expect(input).toBeFocused()

        // Round 2: Skip via keyboard -> focus moves to Next Word
        const skipBtn = page.getByRole('button', { name: 'Skip', exact: true })
        await skipBtn.focus()
        await page.keyboard.press('Enter')
        await expect(nextBtn).toBeVisible()
        await expect(nextBtn).toBeFocused()

        // Advance and complete remaining 3 rounds with wrong answers
        for (let i = 0; i < 3; i++) {
            await page.keyboard.press('Enter')
            await expect(input).toBeFocused()
            await input.fill('zzzzz')
            await input.press('Enter')
            if (i < 2) {
                await expect(nextBtn).toBeFocused()
            }
        }

        // Session completion: focus moves to SessionSummaryCard h2 (not stranded on #word-answer)
        const summaryHeading = page.getByRole('heading', { level: 2, name: 'Session complete', exact: true })
        await expect(summaryHeading).toBeVisible()
        await expect(summaryHeading).toBeFocused()
        await expect(input).toBeHidden()

        // Tab to <summary>, expand <details>, Tab into scrollable IncorrectCharsTable region, and scroll with ArrowDown
        await page.keyboard.press('Tab')
        const summaryToggle = page.locator('details summary').first()
        await expect(summaryToggle).toBeFocused()
        await page.keyboard.press('Enter')

        const tableRegion = page.getByRole('region', { name: 'Most frequent errors' })
        await expect(tableRegion).toBeVisible()
        await page.keyboard.press('Tab')
        await expect(tableRegion).toBeFocused()

        const metricsBefore = await tableRegion.evaluate((el) => ({
            scrollHeight: el.scrollHeight,
            clientHeight: el.clientHeight,
            scrollTop: el.scrollTop,
        }))
        expect(metricsBefore.scrollHeight).toBeGreaterThan(metricsBefore.clientHeight)

        for (let step = 0; step < 5; step++) {
            await page.keyboard.press('ArrowDown')
        }
        await expect.poll(async () => tableRegion.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
    })

    test('/dates hands focus across submit, next, and session completion', async ({ page }) => {
        await page.goto('/dates')
        await expect(page.getByTestId('question-display')).toBeVisible()
        await fiveQuestionSession(page)

        const input = page.locator('#date-answer')
        const nextBtn = page.getByRole('button', { name: 'Next Date', exact: true })

        for (let round = 0; round < 5; round++) {
            if (round === 0) {
                await input.focus()
            } else {
                await expect(input).toBeFocused()
            }
            await input.fill('wrong')
            await page.getByRole('button', { name: 'Check', exact: true }).click()
            if (round < 4) {
                await expect(nextBtn).toBeVisible()
                await expect(nextBtn).toBeFocused()
                await page.keyboard.press('Enter')
                await expect(nextBtn).toBeHidden()
            }
        }

        const summaryHeading = page.getByRole('heading', { level: 2, name: 'Session complete', exact: true })
        await expect(summaryHeading).toBeVisible()
        await expect(summaryHeading).toBeFocused()
    })

    test('/kanji hands focus across option selection, next, and session completion', async ({ page }) => {
        await page.route('**/data/kanji/n5.json', route => route.fulfill({ json: kanji }))
        await page.goto('/kanji')
        await expect(page.getByTestId('question-display')).toBeVisible()
        await fiveQuestionSession(page)

        const firstOption = page.locator('#kanji-options button').first()
        const nextBtn = page.getByRole('button', { name: 'Next Kanji', exact: true })

        for (let round = 0; round < 5; round++) {
            if (round === 0) {
                await firstOption.focus()
            } else {
                await expect(firstOption).toBeFocused()
            }
            await page.keyboard.press('Enter')
            if (round < 4) {
                await expect(nextBtn).toBeVisible()
                await expect(nextBtn).toBeFocused()
                await page.keyboard.press('Enter')
                await expect(nextBtn).toBeHidden()
            }
        }

        const summaryHeading = page.getByRole('heading', { level: 2, name: 'Session complete', exact: true })
        await expect(summaryHeading).toBeVisible()
        await expect(summaryHeading).toBeFocused()
    })
})
