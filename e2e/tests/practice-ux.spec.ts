import { readFileSync } from 'node:fs'
import path from 'node:path'
import { test, expect } from '../fixtures'
import { mockWordset, mockWordsetManifest, kanji, fiveQuestionSession } from '../fixtures/practice'
import type { Page } from '@playwright/test'

const n5Kanji = JSON.parse(
    readFileSync(path.join(process.cwd(), 'public', 'kanji-n5.json'), 'utf8'),
) as Array<{ char: string; reading: string }>

const settings = (page: Page) => page.getByRole('dialog', { name: 'Practice Settings', exact: true })
const question = (page: Page) => page.getByTestId('question-display')

for (const game of ['words', 'numbers', 'dates', 'kanji'] as const) {
    test(`${game} reviews only unique missed questions and clears review on restart`, async ({ page }) => {
        await mockWordset(page)
        await page.route('**/kanji-n*.json', route => route.fulfill({ json: kanji }))
        await page.goto(`/${game}`)
        await expect(question(page)).toBeVisible()
        await fiveQuestionSession(page)
        const missed = new Set<string>()
        const next = game === 'words' ? 'Next Word' : game === 'numbers' ? 'Next Number' : game === 'dates' ? 'Next Date' : 'Next Kanji'
        for (let index = 0; index < 5; index++) {
            const prompt = (await question(page).textContent())!.trim()
            missed.add(prompt)
            if (game === 'words' || game === 'dates') {
                await page.getByRole('textbox').fill('zzzz')
                await page.getByRole('button', { name: 'Check', exact: true }).click()
            } else if (game === 'numbers') {
                await page.locator('#number-pad').getByRole('button', { name: '万', exact: true }).click()
                await page.getByRole('button', { name: 'Check', exact: true }).click()
            } else {
                const expected = n5Kanji.find(item => item.char === prompt)!
                await page.locator('#kanji-options button').filter({ hasNot: page.locator('[lang="ja"]', { hasText: expected.reading }) }).first().click()
            }
            await expect(page.getByText('Incorrect', { exact: true })).toBeVisible()
            if (index < 4) await page.getByRole('button', { name: next, exact: true }).click()
        }
        await expect(page.getByRole('heading', { name: 'Session complete', exact: true })).toBeVisible()
        await expect(page.getByText(`${missed.size} items to review`, { exact: true })).toBeVisible()
        await page.getByRole('button', { name: 'Practice missed items', exact: true }).click()
        await expect(page.getByText('Reviewing missed items', { exact: true })).toBeVisible()
        for (let index = 0; index < missed.size; index++) {
            await expect(question(page)).toBeVisible()
            const prompt = (await question(page).textContent())!.trim()
            expect(missed.has(prompt)).toBe(true)
            // Answer correctly where the fixture exposes the expected reading. Dates uses skips to exercise review-of-review.
            if (game === 'words') {
                await page.getByRole('textbox').fill('aiu')
                await page.getByRole('button', { name: 'Check', exact: true }).click()
            } else if (game === 'numbers') {
                const symbols = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十']
                await page.locator('#number-pad').getByRole('button', { name: symbols[Number(prompt)]!, exact: true }).click()
                await page.getByRole('button', { name: 'Check', exact: true }).click()
            } else if (game === 'kanji') {
                const answer = n5Kanji.find(item => item.char === prompt)!
                await page.locator('#kanji-options button').filter({ has: page.locator('[lang="ja"]', { hasText: answer.reading }) }).first().click()
            } else await page.getByRole('button', { name: 'Skip', exact: true }).click()
            if (game !== 'dates') {
                await expect(page.getByText('Correct!', { exact: true })).toBeVisible()
                if (index < missed.size - 1) await page.getByRole('button', { name: next, exact: true }).click()
            }
        }
        await expect(page.getByRole('heading', { name: 'Session complete', exact: true })).toBeVisible()
        if (game !== 'dates') await expect(page.getByRole('button', { name: 'Practice missed items', exact: true })).toBeHidden()
        else await expect(page.getByRole('button', { name: 'Practice missed items', exact: true })).toBeVisible()
        await page.getByRole('button', { name: 'Restart session', exact: true }).click()
        await expect(page.getByText('Reviewing missed items', { exact: true })).toBeHidden()
        await expect(page.getByTestId('session-progress')).toContainText('of 5')
    })
}

test('mobile settings cancel preserves input, apply restarts and persists the configuration', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/dates')
    // Start an active session so subject changes display the restart notice.
    await page.getByRole('button', { name: 'Skip', exact: true }).click()
    const input = page.getByRole('textbox', { name: 'Your answer in hiragana or romaji' })
    await input.fill('unfinished')
    const initial = (await question(page).textContent())!
    await page.getByTestId('settings-trigger').click()
    await settings(page).getByRole('button', { name: '20', exact: true }).click()
    await expect(settings(page).getByText(/Changing settings starts/)).toBeHidden()
    await settings(page).getByRole('radio', { name: 'Months', exact: true }).click()
    await expect(settings(page).getByText(/Changing settings starts/)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(settings(page)).toBeHidden()
    await expect(input).toHaveValue('unfinished')
    await expect(question(page)).toHaveText(initial)
    await page.getByTestId('settings-trigger').click()
    await settings(page).getByRole('radio', { name: 'Months', exact: true }).click()
    await settings(page).getByRole('button', { name: '20', exact: true }).click()
    await settings(page).getByRole('button', { name: 'Save Settings', exact: true }).click()
    await expect(input).toHaveValue('')
    await expect(page.getByTestId('session-progress')).toContainText('of 20')
    await page.reload()
    await expect(page.getByTestId('session-progress')).toContainText('of 20')
    await expect(page.getByText('Write the month reading', { exact: true })).toBeVisible()
})

test('beginner preset preserves saved settings while explicit save persists and practice-again resumes saved session', async ({ page }) => {
    const customSettings = {
        version: 1,
        playMode: 'session',
        targetCount: 20,
        mode: 'katakana',
        gameType: 'characters',
        filter: null,
    }
    await page.addInitScript(saved => {
        if (!sessionStorage.getItem('seed-custom-words')) {
            localStorage.setItem('practice-settings-words-v1', JSON.stringify(saved))
            sessionStorage.setItem('seed-custom-words', '1')
        }
    }, customSettings)

    await page.goto('/')
    await expect(page.getByTestId('game-selector')).toHaveCount(4)
    for (const description of await page.getByTestId('game-selector').locator('p').all()) await expect(description).toBeVisible()

    // First-time spotlight shows beginner bar; clicking runs 5 hiragana Guess questions without overwriting saved settings.
    await page.getByRole('button', { name: 'Start hiragana · 5 questions', exact: true }).click()
    await expect(page.getByTestId('guess-option')).toHaveCount(3)
    await expect(page).toHaveURL('/words')
    await expect(page.getByTestId('session-progress')).toContainText('of 5')
    expect(await page.evaluate(() => localStorage.getItem('practice-settings-words-v1'))).toBe(JSON.stringify(customSettings))

    // Returning to Home shows Practice again bar above the grid and moves beginner entry to a secondary link.
    await page.getByRole('link', { name: 'Home', exact: true }).click()
    await expect(page.getByRole('link', { name: 'Practice again', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Start hiragana · 5 questions', exact: true })).toHaveCount(0)
    const secondaryBeginner = page.getByRole('link', { name: /Start hiragana · 5 questions/ })
    await expect(secondaryBeginner).toBeVisible()

    // Practice again resumes the saved custom settings rather than the ephemeral beginner preset.
    await page.getByRole('link', { name: 'Practice again', exact: true }).click()
    await expect(page.getByTestId('session-progress')).toContainText('0 of 20 completed')

    // Opening settings during a beginner preset session and clicking Save Settings persists the new settings.
    await page.goto('/words?preset=beginner')
    await expect(page.getByTestId('guess-option')).toHaveCount(3)
    await expect(page.getByTestId('session-progress')).toContainText('of 5')
    await page.getByTestId('settings-trigger').click()
    await settings(page).getByRole('button', { name: '10', exact: true }).click()
    await settings(page).getByRole('button', { name: 'Save Settings', exact: true }).click()
    await expect(page.getByTestId('session-progress')).toContainText('of 10')
    const persisted = await page.evaluate(() => JSON.parse(localStorage.getItem('practice-settings-words-v1') || '{}'))
    expect(persisted.targetCount).toBe(10)
    expect(persisted.gameType).toBe('guess')
})

test('every theme defines real colors; mobile feedback stays in normal document flow', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 })
    await mockWordset(page)
    await page.goto('/words')
    await expect(question(page)).toBeVisible()
    const colors = new Set<string>()
    for (const theme of ['notebook', 'notebook-dark', 'notebook-indigo', 'midnight', 'sakura', 'ocean', 'forest', 'sunset', 'daylight', 'lavender', 'mint']) {
        await page.evaluate(value => { localStorage.setItem('theme', value); window.dispatchEvent(new CustomEvent('kana-words-preference', { detail: 'theme' })) }, theme)
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
        const result = await page.evaluate(() => ({ background: getComputedStyle(document.body).backgroundColor, scheme: getComputedStyle(document.documentElement).colorScheme }))
        colors.add(result.background)
        expect(result.scheme).toBe(['notebook', 'daylight', 'lavender', 'mint'].includes(theme) ? 'light' : 'dark')
    }
    expect(colors.size).toBe(11)
    await expect(page.getByTestId('session-progress')).toBeInViewport()
    await page.getByRole('textbox').fill('zzzz')
    await page.getByRole('button', { name: 'Check', exact: true }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Incorrect' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Next Word', exact: true })).toBeVisible()
    await page.getByText('Review details', { exact: true }).click()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    const fixed = await page.locator('main button').evaluateAll(buttons => buttons.filter(button => getComputedStyle(button).position === 'fixed').length)
    expect(fixed).toBe(0)
})

test('long word content and translated settings fit a narrow viewport and return keyboard focus', async ({ page }) => {
    const { fixtureManifest } = await import('../../src/test/wordset-fixture')
    const longWord = { version: 1, hiraganaWords: [{ kana: 'あ'.repeat(24), romaji: 'a'.repeat(24), type: 'hiragana', groups: ['h1'] }], katakanaWords: [], bothForms: [] }
    await page.route('**/wordsets/manifest.json', route => route.fulfill({ json: fixtureManifest(longWord) }))
    await page.route('**/wordsets/*-*.json', route => route.fulfill({ json: longWord }))
    await page.addInitScript(() => localStorage.setItem('practice-settings-words-v1', JSON.stringify({ version: 1, mode: 'custom', gameType: 'words', playMode: 'session', targetCount: 5, filter: { minLength: 1, maxLength: 100, selectedGroups: ['h1'] } })))
    await page.setViewportSize({ width: 320, height: 640 })
    await page.goto('/words')
    await page.getByRole('button', { name: 'Download', exact: true }).click()
    await expect(question(page)).toHaveText('あ'.repeat(24))
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    for (const lang of ['ES', 'JA', 'EN']) {
        await page.locator('.lang-switch').getByRole('radio').filter({ hasText: lang }).click()
        if (lang === 'ES') {
            await page.getByRole('button', { name: 'Descargar', exact: true }).click()
            await expect(page.getByRole('button', { name: 'Descargar', exact: true })).toBeHidden()
        }
        await page.getByTestId('settings-trigger').click()
        const dialog = page.getByRole('dialog')
        await expect(dialog).toBeVisible()
        const bounds = (await dialog.boundingBox())!
        expect(bounds.x).toBeGreaterThanOrEqual(0)
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(320)
        await page.keyboard.press('Escape')
        await expect(dialog).toBeHidden()
        await expect(page.getByTestId('settings-trigger')).toBeFocused()
    }
})

test('beginner preset remains usable without local storage', async ({ browser, baseURL }) => {
    const context = await browser.newContext()
    await context.addInitScript(() => {
        Storage.prototype.setItem = () => { throw new Error('Storage unavailable') }
        Storage.prototype.getItem = () => null
    })
    const page = await context.newPage()
    await page.goto(`${baseURL}/words?preset=beginner`)
    await expect(page.getByTestId('guess-option')).toHaveCount(3)
    await expect(page.getByTestId('session-progress').locator('progress')).toHaveAttribute('max', '5')
    await context.close()
})

const kanjiDeck = {
    version: 1,
    items: kanji.slice(0, 2).map((entry, index) => ({ key: entry.char, source: 'saved', addedAt: index + 1, question: entry })),
}
const wordsDeck = {
    version: 1,
    items: [
        { key: 'hiragana:あいう:', source: 'saved', addedAt: 1, question: { word: { kana: 'あいう', romaji: 'aiu', type: 'hiragana', groups: ['h1'] }, options: null } },
        { key: 'hiragana:かき:', source: 'missed', addedAt: 2, question: { word: { kana: 'かき', romaji: 'kaki', type: 'hiragana', groups: ['h2'] }, options: null } },
    ],
}

for (const storedPacing of [null, { playMode: 'infinite', targetCount: 20 }] as const) {
    const label = storedPacing ? 'with saved non-default pacing' : 'with default preferences'

    test(`/kanji?review=1 starts the saved deck on a hard load ${label}`, async ({ page }) => {
        await page.route('**/kanji-n*.json', route => route.fulfill({ json: kanji }))
        await page.addInitScript(([deck, pacing]) => {
            localStorage.setItem('review-deck-kanji-v1', JSON.stringify(deck))
            if (pacing) localStorage.setItem('practice-settings-kanji-v1', JSON.stringify({ version: 1, difficulty: 'easy', ...pacing }))
        }, [kanjiDeck, storedPacing] as const)
        await page.goto('/kanji?review=1')
        await expect(page.getByText('Reviewing saved & missed items')).toBeVisible()
        await expect(page.getByTestId('stats-display')).toContainText('2 rounds left')
        await expect(page).toHaveURL('/kanji')
    })

    test(`/words?review=1 starts the saved deck on a hard load ${label}`, async ({ page }) => {
        await mockWordset(page)
        await page.addInitScript(([deck, pacing]) => {
            localStorage.setItem('review-deck-words-v1', JSON.stringify(deck))
            if (pacing) localStorage.setItem('practice-settings-words-v1', JSON.stringify({ version: 1, mode: 'hiragana', gameType: 'words', filter: null, ...pacing }))
        }, [wordsDeck, storedPacing] as const)
        await page.goto('/words?review=1')
        await expect(page.getByText('Reviewing saved & missed items')).toBeVisible()
        await expect(page.getByTestId('stats-display')).toContainText('2 rounds left')
        await expect(page).toHaveURL('/words')
    })
}

test('before the desktop wordset loads, /words renders a loading skeleton with disabled controls and keeps the words deck empty', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await mockWordsetManifest(page)
    await page.route('**/wordsets/*-*.json', () => new Promise(() => {}))
    await page.goto('/words')
    await expect(page.getByTestId('question-display-skeleton')).toBeVisible()
    await expect(question(page)).toHaveCount(0)
    await expect(page.getByRole('textbox')).toHaveAttribute('readonly', '')
    await expect(page.getByRole('button', { name: 'Check', exact: true })).toBeDisabled()
    await expect(page.getByRole('button', { name: 'Skip', exact: true })).toBeDisabled()
    expect(await page.evaluate(() => localStorage.getItem('review-deck-words-v1'))).toBeNull()
})
