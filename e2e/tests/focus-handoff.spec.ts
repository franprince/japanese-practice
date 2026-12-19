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

const seededWordsDeck = {
    version: 1,
    items: [
        {
            key: 'hiragana:ぎゅう:',
            source: 'missed',
            addedAt: 3,
            question: {
                word: { kana: 'ぎゅう', romaji: 'gyuu', type: 'hiragana', groups: ['h1'], meaning: 'beef / cow' },
                options: null,
            },
        },
        {
            key: 'hiragana:こきゃく:',
            source: 'saved',
            addedAt: 2,
            question: {
                word: { kana: 'こきゃく', romaji: 'kokyaku', type: 'hiragana', groups: ['h1'], meaning: 'customer' },
                options: null,
            },
        },
        {
            key: 'hiragana:れんしゅう:',
            source: 'saved',
            addedAt: 1,
            question: {
                word: { kana: 'れんしゅう', romaji: 'renshuu', type: 'hiragana', groups: ['h1'], meaning: 'practice' },
                options: null,
            },
        },
    ],
}

const seededKanjiDeck = {
    version: 1,
    items: [
        {
            key: '山',
            source: 'saved',
            addedAt: 2,
            question: { char: '山', reading: 'やま', meaning_en: 'mountain', jlpt: 'jlpt-n5' },
        },
        {
            key: '川',
            source: 'missed',
            addedAt: 1,
            question: { char: '川', reading: 'かわ', meaning_en: 'river', jlpt: 'jlpt-n5' },
        },
    ],
}

test.describe('Review deck keyboard focus handoffs', () => {
    test('/ keeps focus predictable across row removal, filter empty, clear confirmation, and closing an emptied dialog', async ({ page }) => {
        await page.addInitScript(({ wordsDeck, kanjiDeck }) => {
            localStorage.setItem('review-deck-words-v1', JSON.stringify(wordsDeck))
            localStorage.setItem('review-deck-kanji-v1', JSON.stringify(kanjiDeck))
        }, { wordsDeck: seededWordsDeck, kanjiDeck: seededKanjiDeck })

        await page.goto('/')
        const homeCard = page.getByTestId('home-review-deck-card')
        await expect(homeCard).toBeVisible()

        const manageBtn = homeCard.getByRole('button', { name: 'Manage', exact: true })
        await manageBtn.focus()
        await page.keyboard.press('Enter')

        const dialog = page.getByTestId('review-deck-manager-dialog')
        await expect(dialog).toBeVisible()

        // Remove middle word row -> focus moves to next row's remove button
        const removeMiddle = dialog.getByRole('button', { name: 'Remove こきゃく from review deck', exact: true })
        await removeMiddle.focus()
        await page.keyboard.press('Enter')
        await expect(dialog.getByRole('button', { name: 'Remove れんしゅう from review deck', exact: true })).toBeFocused()

        // Filter to Missed (1), remove the only missed item -> focus moves to All filter button
        const missedFilter = dialog.getByRole('button', { name: 'Missed (1)', exact: true })
        await missedFilter.focus()
        await page.keyboard.press('Enter')
        const removeMissed = dialog.getByRole('button', { name: 'Remove ぎゅう from review deck', exact: true })
        await removeMissed.focus()
        await page.keyboard.press('Enter')
        const allFilter = dialog.getByRole('button', { name: 'All (1)', exact: true })
        await expect(allFilter).toBeFocused()

        // Switch back to All, open Clear deck -> focus moves to Cancel; Cancel -> focus returns to Clear deck
        await page.keyboard.press('Enter')
        const clearDeckBtn = dialog.getByRole('button', { name: 'Clear deck', exact: true })
        await clearDeckBtn.focus()
        await page.keyboard.press('Enter')
        const cancelClearBtn = dialog.getByRole('button', { name: 'Cancel', exact: true })
        await expect(cancelClearBtn).toBeFocused()
        await page.keyboard.press('Enter')
        await expect(clearDeckBtn).toBeFocused()

        // Confirm clear -> focus moves to Close button
        await page.keyboard.press('Enter')
        await expect(cancelClearBtn).toBeFocused()
        await page.keyboard.press('Shift+Tab')
        const confirmClearBtn = dialog.getByRole('button', { name: 'Yes, clear deck', exact: true })
        await expect(confirmClearBtn).toBeFocused()
        await page.keyboard.press('Enter')
        const closeBtn = dialog.getByRole('button', { name: 'Close review deck', exact: true })
        await expect(closeBtn).toBeFocused()

        // Switch to Kanji deck via RadioOptionGroup keyboard navigation, remove last row -> focus moves to previous row's remove button
        const wordsRadio = dialog.getByRole('radio', { name: 'Words (0)', exact: true })
        await wordsRadio.focus()
        await page.keyboard.press('ArrowRight')
        await expect(dialog.getByRole('radio', { name: 'Kanji (2)', exact: true })).toBeFocused()
        const removeLastKanji = dialog.getByRole('button', { name: 'Remove 川 from review deck', exact: true })
        await removeLastKanji.focus()
        await page.keyboard.press('Enter')
        const removeRemainingKanji = dialog.getByRole('button', { name: 'Remove 山 from review deck', exact: true })
        await expect(removeRemainingKanji).toBeFocused()

        // Remove final item across both decks -> focus moves to Close button
        await page.keyboard.press('Enter')
        await expect(closeBtn).toBeFocused()

        // Close emptied dialog with Escape -> HomeReviewDeckCard is unmounted, focus falls back to #main-content
        await page.keyboard.press('Escape')
        await expect(dialog).toBeHidden()
        await expect(homeCard).toBeHidden()
        await expect(page.locator('#main-content')).toBeFocused()
    })

    test('/words restores focus on ReviewDeckBanner cancel and falls back to #main-content on emptied dialog close', async ({ page, wordsPage }) => {
        await page.route('**/wordsets/manifest.json', route => route.fulfill({ json: fixtureManifest(richWordset) }))
        await page.route('**/wordsets/*-*.json', route => route.fulfill({ json: richWordset }))
        await page.addInitScript((wordsDeck) => {
            localStorage.setItem('review-deck-words-v1', JSON.stringify(wordsDeck))
        }, { version: 1, items: [seededWordsDeck.items[2]] })

        await wordsPage.goto()
        const input = page.locator('#word-answer')
        await expect(input).toBeVisible()

        // Answer once so session is in progress and ReviewDeckBanner requires confirmation
        await input.fill('zzzzz')
        await input.press('Enter')

        const banner = page.getByTestId('review-deck-banner')
        await expect(banner).toBeVisible()
        const startReviewBtn = banner.getByRole('button', { name: 'Review saved & missed', exact: true })
        await startReviewBtn.focus()
        await page.keyboard.press('Enter')

        await page.keyboard.press('Tab')
        const cancelBtn = banner.getByRole('button', { name: 'Cancel', exact: true })
        await expect(cancelBtn).toBeFocused()
        await page.keyboard.press('Enter')
        await expect(startReviewBtn).toBeFocused()

        // Open Manage, clear deck, and close via Close button -> banner unmounts, focus falls back to #main-content
        const manageBtn = banner.getByRole('button', { name: 'Manage', exact: true })
        await manageBtn.focus()
        await page.keyboard.press('Enter')

        const dialog = page.getByTestId('review-deck-manager-dialog')
        await expect(dialog).toBeVisible()
        const clearDeckBtn = dialog.getByRole('button', { name: 'Clear deck', exact: true })
        await clearDeckBtn.focus()
        await page.keyboard.press('Enter')
        await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused()
        await page.keyboard.press('Shift+Tab')
        await page.keyboard.press('Enter')

        const closeBtn = dialog.getByRole('button', { name: 'Close review deck', exact: true })
        await expect(closeBtn).toBeFocused()
        await page.keyboard.press('Enter')
        await expect(dialog).toBeHidden()
        await expect(banner).toBeHidden()
        await expect(page.locator('#main-content')).toBeFocused()
    })

    test('/kanji restores focus on ReviewDeckBanner cancel and falls back to #main-content on emptied dialog Escape', async ({ page }) => {
        await page.route('**/data/kanji/n5.json', route => route.fulfill({ json: kanji }))
        await page.addInitScript((kanjiDeck) => {
            localStorage.setItem('review-deck-kanji-v1', JSON.stringify(kanjiDeck))
        }, seededKanjiDeck)

        await page.goto('/kanji')
        const firstOption = page.locator('#kanji-options button').first()
        await expect(firstOption).toBeVisible()
        await expect(page.locator('#main-content[data-hydrated]')).toBeAttached()

        // Answer once so session is in progress
        await firstOption.focus()
        await page.keyboard.press('Enter')

        const banner = page.getByTestId('review-deck-banner')
        await expect(banner).toBeVisible()
        const startReviewBtn = banner.getByRole('button', { name: 'Review saved & missed', exact: true })
        await startReviewBtn.focus()
        await page.keyboard.press('Enter')

        await page.keyboard.press('Tab')
        const cancelBtn = banner.getByRole('button', { name: 'Cancel', exact: true })
        await expect(cancelBtn).toBeFocused()
        await page.keyboard.press('Enter')
        await expect(startReviewBtn).toBeFocused()

        // Open Manage, remove last kanji row -> focus moves to previous row's remove button
        const manageBtn = banner.getByRole('button', { name: 'Manage', exact: true })
        await manageBtn.focus()
        await page.keyboard.press('Enter')

        const dialog = page.getByTestId('review-deck-manager-dialog')
        await expect(dialog).toBeVisible()
        const removeLast = dialog.getByRole('button', { name: 'Remove 川 from review deck', exact: true })
        await removeLast.focus()
        await page.keyboard.press('Enter')
        await expect(dialog.getByRole('button', { name: 'Remove 山 from review deck', exact: true })).toBeFocused()

        // Clear remaining deck (1 or 2 items depending on whether round 1 was missed) -> focus moves to Close button
        const clearDeckBtn = dialog.getByRole('button', { name: 'Clear deck', exact: true })
        await clearDeckBtn.focus()
        await page.keyboard.press('Enter')
        await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused()
        await page.keyboard.press('Shift+Tab')
        await page.keyboard.press('Enter')
        await expect(dialog.getByRole('button', { name: 'Close review deck', exact: true })).toBeFocused()

        await page.keyboard.press('Escape')
        await expect(dialog).toBeHidden()
        await expect(banner).toBeHidden()
        await expect(page.locator('#main-content')).toBeFocused()
    })
})
