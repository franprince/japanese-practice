import { readFileSync } from 'node:fs'
import path from 'node:path'
import { test, expect } from '../fixtures'
import { fiveQuestionSession, finishSession, kanji } from '../fixtures/practice'

const n5Kanji = JSON.parse(
    readFileSync(path.join(process.cwd(), 'public', 'kanji-n5.json'), 'utf8'),
) as Array<{ char: string; reading: string; meaning_en?: string }>

const exactly = (text: string) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`)

test.describe('Kanji game', () => {
    test.beforeEach(async ({ kanjiPage, page }) => {
        await page.route('**/kanji-n*.json', route => route.fulfill({ json: route.request().url().endsWith('kanji-n5.json') ? kanji : [] }))
        const n5Loaded = page.waitForResponse(response => response.url().endsWith('/kanji-n5.json'))
        await kanjiPage.goto()
        await n5Loaded
        await expect(page.locator('#kanji-options button')).toHaveCount(3)
    })
    test('difficulty changes the available hints', async ({ page }) => {
        const options = page.locator('#kanji-options')
        const getCurrentExpected = async (source: Array<{ char: string; reading: string; meaning_en?: string }>) => {
            const char = (await page.getByTestId('question-display').textContent())?.trim()
            const expected = source.find(entry => entry.char === char)
            expect(expected).toBeDefined()
            return expected!
        }

        // Easy shows reading, romaji, and meaning on each option card.
        const easyExpected = await getCurrentExpected(n5Kanji)
        const easyOption = options.locator('button').filter({ has: page.locator('[lang="ja"]', { hasText: exactly(easyExpected.reading) }) }).first()
        await expect(easyOption.locator('[lang="ja"]')).toBeVisible()
        await expect(easyOption.locator('div.text-muted-foreground > span')).toHaveCount(2)
        await expect(easyOption.getByText(easyExpected.meaning_en!, { exact: true })).toBeVisible()

        // Medium shows reading and meaning without romaji.
        await page.getByTestId('settings-trigger').click()
        let settings = page.getByRole('dialog', { name: 'Practice Settings', exact: true })
        await settings.getByRole('radio', { name: /^Medium/ }).click()
        await settings.getByRole('button', { name: 'Save Settings', exact: true }).click()
        await expect(options.locator('button').first().locator('div.text-muted-foreground > span')).toHaveCount(1)
        await expect(page.getByTestId('question-display')).toHaveText(new RegExp(`^[${kanji.map(entry => entry.char).join('')}]$`))
        const mediumExpected = await getCurrentExpected(kanji)
        const mediumOption = options.locator('button').filter({ has: page.locator('[lang="ja"]', { hasText: exactly(mediumExpected.reading) }) }).first()
        await expect(mediumOption.getByText(mediumExpected.meaning_en!, { exact: true })).toBeVisible()

        // Hard shows only the reading without romaji or meaning.
        await page.getByTestId('settings-trigger').click()
        settings = page.getByRole('dialog', { name: 'Practice Settings', exact: true })
        await settings.getByRole('radio', { name: /^Hard/ }).click()
        await settings.getByRole('button', { name: 'Save Settings', exact: true }).click()
        await expect(options.locator('button div.text-muted-foreground')).toHaveCount(0)
        await expect(options.locator('[lang="ja"]')).toHaveCount(3)
    })
    test('correct and incorrect options produce distinct feedback and lock answers', async ({ page }) => {
        for (const correct of [true, false]) {
            const char = (await page.getByTestId('question-display').textContent())?.trim()
            const expected = (correct ? n5Kanji : kanji).find(entry => entry.char === char)
            expect(expected).toBeDefined()
            const optionButtons = page.locator('#kanji-options button')
            const target = correct
                ? optionButtons.filter({ has: page.locator('[lang="ja"]', { hasText: exactly(expected!.reading) }) }).first()
                : optionButtons.filter({ hasNot: page.locator('[lang="ja"]', { hasText: exactly(expected!.reading) }) }).first()
            await target.click()
            await expect(page.getByText(correct ? 'Correct!' : 'Incorrect', { exact: true })).toBeVisible()
            for (const button of await optionButtons.all()) await expect(button).toBeDisabled()
            await page.keyboard.press('Enter')
            await expect(optionButtons.first()).toBeEnabled()
            await expect(page.getByRole('button', { name: 'Next Kanji', exact: true })).toBeHidden()
        }
    })
    test('settings open and dismiss with Escape', async ({ page }) => {
        await page.getByTestId('settings-trigger').click()
        const settings = page.getByRole('dialog', { name: 'Practice Settings', exact: true })
        await expect(settings.getByRole('button', { name: 'Session', exact: true })).toBeVisible()
        await page.keyboard.press('Escape')
        await expect(settings).toBeHidden()
    })
    test('completes exactly five answers and restarts the session', async ({ page }) => {
        await fiveQuestionSession(page)
        await finishSession(page, async () => {
            await page.locator('#kanji-options button').first().click()
        }, 'Next Kanji')
        await expect(page.locator('#kanji-options button').first()).toBeEnabled()
    })
})

test.describe('Kanji answer choices', () => {
    test('alternate characters never create identical reading choices', async ({ kanjiPage, page }) => {
        // Place alternate characters with identical readings at the tail of N4 so
        // Math.random = () => 0.9999 selects '一' and would pick '壱'/'弌' if
        // duplicate readings were not excluded.
        const entries = [
            { char: '三', reading: 'さん', meaning_en: 'three' },
            { char: '二', reading: 'に', meaning_en: 'two' },
            { char: '弌', reading: 'いち', meaning_en: 'one' },
            { char: '壱', reading: 'いち', meaning_en: 'one' },
            { char: '一', reading: 'いち', meaning_en: 'one' },
        ]
        await page.addInitScript(() => {
            Math.random = () => 0.9999
            localStorage.setItem('practice-settings-kanji-v1', JSON.stringify({
                version: 1, playMode: 'session', targetCount: 10, difficulty: 'medium',
            }))
        })
        await page.route('**/kanji-n*.json', route => route.fulfill({ json: route.request().url().endsWith('kanji-n4.json') ? entries : [] }))
        await kanjiPage.goto()
        await expect(page.getByTestId('question-display')).toHaveText('一')
        const readings = page.locator('#kanji-options button [lang="ja"]')
        await expect(readings).toHaveCount(3)
        expect(new Set(await readings.allTextContents())).toEqual(new Set(['いち', 'に', 'さん']))
        await page.locator('#kanji-options button').filter({ has: page.getByText('いち', { exact: true }) }).click()
        await expect(page.getByText('Correct!', { exact: true })).toBeVisible()
    })
})

test.describe('Kanji IndexedDB cache lifecycle', () => {
    test('persists level cache, reuses it on reload, and closes connections without blocking schema upgrades', async ({ kanjiPage, page }) => {
        await page.addInitScript(() => {
            localStorage.setItem('practice-settings-kanji-v1', JSON.stringify({
                version: 1, playMode: 'session', targetCount: 10, difficulty: 'medium',
            }))
            const stats = { closed: 0 }
            ;(window as unknown as { __kanjiDbStats: { closed: number } }).__kanjiDbStats = stats
            const originalClose = IDBDatabase.prototype.close
            IDBDatabase.prototype.close = function () {
                stats.closed += 1
                return originalClose.call(this)
            }
        })

        let n5NetworkFetches = 0
        let n4NetworkFetches = 0
        await page.route('**/kanji-n*.json', async route => {
            if (route.request().url().endsWith('kanji-n5.json')) {
                n5NetworkFetches += 1
                await route.fulfill({ json: kanji })
            } else if (route.request().url().endsWith('kanji-n4.json')) {
                n4NetworkFetches += 1
                await route.fulfill({ json: kanji })
            } else {
                await route.fulfill({ json: [] })
            }
        })

        await kanjiPage.goto()
        await expect(page.locator('#kanji-options button')).toHaveCount(3)

        await expect.poll(async () => page.evaluate(() => new Promise<number>(resolve => {
            const open = indexedDB.open('kana-words', 3)
            open.onerror = () => resolve(0)
            open.onsuccess = () => {
                const db = open.result
                const tx = db.transaction('kanjiData', 'readonly')
                const read = tx.objectStore('kanjiData').get('kanji-level-v2-n4')
                tx.oncomplete = () => {
                    const entries = (read.result as { data?: unknown[] } | undefined)?.data ?? []
                    db.close()
                    resolve(entries.length)
                }
                tx.onerror = () => {
                    db.close()
                    resolve(0)
                }
            }
        }))).toBe(kanji.length)

        expect(n5NetworkFetches).toBe(1)
        expect(n4NetworkFetches).toBe(1)

        await page.reload()
        await expect(page.locator('#kanji-options button')).toHaveCount(3)
        expect(n5NetworkFetches).toBe(1)
        expect(n4NetworkFetches).toBe(1)

        // Shared IndexedDB connection stays open across normal transactions
        // and closes cleanly in onversionchange when a schema upgrade occurs.
        expect(await page.evaluate(() => {
            return (window as unknown as { __kanjiDbStats: { closed: number } }).__kanjiDbStats.closed
        })).toBe(0)

        const upgradeProbe = await page.evaluate(() => new Promise<{ upgraded: boolean; blocked: boolean; version: number }>((resolve, reject) => {
            let upgraded = false
            let blocked = false
            const request = indexedDB.open('kana-words', 4)
            request.onblocked = () => {
                blocked = true
                reject(new Error('IndexedDB v4 upgrade blocked by leaked connection'))
            }
            request.onupgradeneeded = () => {
                upgraded = true
            }
            request.onsuccess = () => {
                const version = request.result.version
                request.result.close()
                resolve({ upgraded, blocked, version })
            }
            request.onerror = () => reject(request.error)
        }))

        expect(upgradeProbe).toEqual({
            upgraded: true,
            blocked: false,
            version: 4,
        })

        await expect.poll(async () => page.evaluate(() => {
            return (window as unknown as { __kanjiDbStats: { closed: number } }).__kanjiDbStats.closed
        })).toBeGreaterThanOrEqual(2)
    })
})
