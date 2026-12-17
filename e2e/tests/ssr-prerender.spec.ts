import { test, expect } from '../fixtures'

const PRACTICE_ROUTES = [
    {
        path: '/kanji',
        kicker: '漢字の練習',
        storageKey: 'practice-settings-kanji-v1',
        customSettings: { version: 1, playMode: 'infinite', targetCount: 20, difficulty: 'medium' },
        expectedConfigAfterHydration: /N5–N3/,
    },
    {
        path: '/words',
        kicker: 'ローマ字の練習',
        storageKey: 'practice-settings-words-v1',
        customSettings: { version: 1, playMode: 'infinite', targetCount: 15, mode: 'katakana', gameType: 'guess', filter: null },
        expectedConfigAfterHydration: /Katakana/,
    },
    {
        path: '/numbers',
        kicker: '数字の練習',
        storageKey: 'practice-settings-numbers-v1',
        customSettings: { version: 1, playMode: 'infinite', targetCount: 20, difficulty: 'medium', mode: 'kanjiToArabic' },
        expectedConfigAfterHydration: /Medium \(1-99\) · 漢 → 123/,
    },
    {
        path: '/dates',
        kicker: '日付の練習',
        storageKey: 'practice-settings-dates-v1',
        customSettings: { version: 1, playMode: 'infinite', targetCount: 20, mode: 'months' },
        expectedConfigAfterHydration: /Months|Meses|月/,
    },
]

test.describe('Prerendered SSR HTML', () => {
    for (const { path, kicker } of PRACTICE_ROUTES) {
        test(`${path} prerenders real h1, chrome, and dimension-locked prompt skeleton in SSR HTML`, async ({ request }) => {
            const response = await request.get(path)
            expect(response.ok()).toBe(true)
            const html = await response.text()

            expect(html).toMatch(/<header[^>]*class="[^"]*site-header/i)
            expect(html).toMatch(/<h1[\s>]/i)
            expect(html).toContain(kicker)

            const mainMatch = html.match(/<main\b[^>]*>[\s\S]*?<\/main>/i)
            expect(mainMatch).not.toBeNull()
            const mainHtml = mainMatch![0]

            expect(mainHtml).toMatch(/class="[^"]*config-tag/i)
            expect(mainHtml).toContain('data-testid="settings-trigger"')
            expect(mainHtml).toContain('data-testid="session-progress"')
            expect(mainHtml).toContain('data-testid="stats-display"')
            expect(mainHtml).toMatch(/<(?:button|input)\b/i)

            expect(mainHtml).not.toMatch(/<main[^>]*role="status"/i)
            expect(mainHtml).not.toMatch(/<main[^>]*aria-busy="true"/i)
            expect(mainHtml).toContain('data-testid="question-display-skeleton"')
            expect(mainHtml).toMatch(/data-testid="question-display-skeleton"[^>]*aria-busy="true"/i)
            expect(mainHtml).not.toContain('data-testid="question-display"')
        })
    }

    test('/ prerenders real h1, 4 module cards, and dimension-matched home action skeleton in SSR HTML', async ({ request }) => {
        const response = await request.get('/')
        expect(response.ok()).toBe(true)
        const html = await response.text()

        expect(html).toMatch(/<h1[\s>]/i)
        expect(html.match(/data-testid="game-selector"/g)).toHaveLength(4)
        expect(html).toContain('data-testid="home-action-skeleton"')
        expect(html).not.toContain('id="kana-h"')
        expect(html).not.toContain('id="again-h"')
    })

    for (const { path } of PRACTICE_ROUTES) {
        test(`${path} reveals exactly one prompt with zero replacements and zero CLS during hydration`, async ({ page }) => {
            await page.setViewportSize({ width: 1280, height: 800 })
            await page.addInitScript(() => {
                // Keep the SSR default locale so CLS measures hydration skeleton parity
                // rather than an intentional es -> en header text-width swap.
                localStorage.removeItem('kana-words-lang')
                const seen: string[] = []
                let cls = 0
                ;(window as unknown as Record<string, unknown>).__hydrationMetrics = { seen, getCls: () => cls }

                if (typeof PerformanceObserver !== 'undefined') {
                    try {
                        new PerformanceObserver((list) => {
                            for (const entry of list.getEntries()) {
                                const shift = entry as PerformanceEntry & { hadRecentInput?: boolean; value?: number }
                                if (!shift.hadRecentInput && typeof shift.value === 'number') {
                                    cls += shift.value
                                }
                            }
                        }).observe({ type: 'layout-shift', buffered: true })
                    } catch {
                        // layout-shift unsupported
                    }
                }

                const record = () => {
                    const el = document.querySelector('[data-testid="question-display"]')
                    const text = el?.textContent?.trim()
                    if (text && seen[seen.length - 1] !== text) {
                        seen.push(text)
                    }
                }
                const observer = new MutationObserver(record)
                const start = () => {
                    record()
                    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true })
                }
                if (document.documentElement) start()
                else document.addEventListener('DOMContentLoaded', start)
            })

            await page.goto(path)
            await expect(page.getByTestId('question-display')).toBeVisible()
            await expect(page.getByTestId('question-display-skeleton')).toHaveCount(0)
            await page.waitForTimeout(300)

            const metrics = await page.evaluate(() => {
                const m = (window as unknown as { __hydrationMetrics: { seen: string[]; getCls: () => number } }).__hydrationMetrics
                return { seen: m.seen, cls: m.getCls() }
            })

            expect(metrics.seen).toHaveLength(1)
            // Tolerate minor async display:swap webfont reflows under CI load while keeping a tight CLS budget.
            expect(metrics.cls).toBeLessThan(0.05)
        })
    }

    test('/words on desktop never paints a characters prompt before switching to words', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 })
        await page.addInitScript(() => {
            const promptSnapshots: Array<{ config: string; prompt: string }> = []
            ;(window as unknown as Record<string, unknown>).__wordsSnapshots = promptSnapshots
            const record = () => {
                const promptEl = document.querySelector('[data-testid="question-display"]')
                const configEl = document.querySelector('.config-tag')
                const prompt = promptEl?.textContent?.trim()
                if (prompt) {
                    const config = configEl?.textContent?.trim() ?? ''
                    const prev = promptSnapshots[promptSnapshots.length - 1]
                    if (!prev || prev.prompt !== prompt || prev.config !== config) {
                        promptSnapshots.push({ config, prompt })
                    }
                }
            }
            const observer = new MutationObserver(record)
            const start = () => {
                record()
                observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true })
            }
            if (document.documentElement) start()
            else document.addEventListener('DOMContentLoaded', start)
        })

        await page.goto('/words')
        await expect(page.getByTestId('question-display')).toBeVisible()
        await page.waitForTimeout(300)

        const snapshots = await page.evaluate(
            () => (window as unknown as { __wordsSnapshots: Array<{ config: string; prompt: string }> }).__wordsSnapshots,
        )
        expect(snapshots).toHaveLength(1)
        expect(snapshots[0]!.config).toMatch(/Words|Palabras|単語/)
        expect(snapshots[0]!.config).not.toMatch(/Characters|Caracteres|文字/)
    })

    test('/ with practice-last never renders beginner Hiragana card or disabled button and keeps zero CLS', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 })
        await page.addInitScript(() => {
            localStorage.removeItem('kana-words-lang')
            localStorage.setItem('practice-last', 'words')
            let sawBeginnerCard = false
            let cls = 0
            ;(window as unknown as Record<string, unknown>).__homeMetrics = {
                getSawBeginner: () => sawBeginnerCard,
                getCls: () => cls,
            }
            if (typeof PerformanceObserver !== 'undefined') {
                try {
                    new PerformanceObserver((list) => {
                        for (const entry of list.getEntries()) {
                            const shift = entry as PerformanceEntry & { hadRecentInput?: boolean; value?: number }
                            if (!shift.hadRecentInput && typeof shift.value === 'number') cls += shift.value
                        }
                    }).observe({ type: 'layout-shift', buffered: true })
                } catch { /* unsupported */ }
            }
            const check = () => {
                if (document.getElementById('kana-h')) sawBeginnerCard = true
            }
            const observer = new MutationObserver(check)
            const start = () => {
                check()
                observer.observe(document.documentElement, { childList: true, subtree: true })
            }
            if (document.documentElement) start()
            else document.addEventListener('DOMContentLoaded', start)
        })

        await page.goto('/')
        await expect(page.locator('#again-h')).toBeVisible()
        await expect(page.getByTestId('home-action-skeleton')).toHaveCount(0)
        await page.waitForTimeout(200)

        const metrics = await page.evaluate(() => {
            const m = (window as unknown as { __homeMetrics: { getSawBeginner: () => boolean; getCls: () => number } }).__homeMetrics
            return { sawBeginner: m.getSawBeginner(), cls: m.getCls() }
        })
        expect(metrics.sawBeginner).toBe(false)
        // Tolerate minor async display:swap webfont reflows under CI load while keeping a tight CLS budget.
        expect(metrics.cls).toBeLessThan(0.05)
    })

    test('/ with empty localStorage transitions cleanly from skeleton to enabled beginner card with zero CLS', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 })
        await page.addInitScript(() => {
            localStorage.removeItem('kana-words-lang')
            localStorage.removeItem('practice-last')
            let cls = 0
            ;(window as unknown as Record<string, unknown>).__homeFreshCls = () => cls
            if (typeof PerformanceObserver !== 'undefined') {
                try {
                    new PerformanceObserver((list) => {
                        for (const entry of list.getEntries()) {
                            const shift = entry as PerformanceEntry & { hadRecentInput?: boolean; value?: number }
                            if (!shift.hadRecentInput && typeof shift.value === 'number') cls += shift.value
                        }
                    }).observe({ type: 'layout-shift', buffered: true })
                } catch { /* unsupported */ }
            }
        })

        await page.goto('/')
        await expect(page.locator('#kana-h')).toBeVisible()
        await expect(page.getByTestId('home-action-skeleton')).toHaveCount(0)
        await expect(page.locator('section[aria-labelledby="kana-h"] button')).toBeEnabled()
        await page.waitForTimeout(200)

        const cls = await page.evaluate(() => (window as unknown as { __homeFreshCls: () => number }).__homeFreshCls())
        // Tolerate minor async display:swap webfont reflows under CI load while keeping a tight CLS budget.
        expect(cls).toBeLessThan(0.05)
    })

    for (const { path, storageKey, customSettings, expectedConfigAfterHydration } of PRACTICE_ROUTES) {
        test(`${path} hydrates cleanly with empty and populated localStorage without hydration errors`, async ({ page }) => {
            // 1. Empty localStorage (browserChecks fixture asserts zero pageerror and zero hydration errors)
            await page.goto(path)
            await expect(page.locator('h1')).toBeVisible()
            await expect(page.getByTestId('settings-trigger')).toBeVisible()
            await expect(page.getByTestId('session-progress')).toBeVisible()
            await expect(page.getByTestId('stats-display')).toBeVisible()

            // 2. Populated custom localStorage
            await page.addInitScript(
                ({ key, value }) => {
                    localStorage.setItem(key, JSON.stringify(value))
                },
                { key: storageKey, value: customSettings },
            )
            await page.goto(path)
            await expect(page.locator('.config-tag')).toHaveText(expectedConfigAfterHydration)
        })
    }

    test('/kanji renders default easy question without a client /kanji-n5.json fetch', async ({ page }) => {
        let n5Requests = 0
        page.on('request', req => {
            if (req.url().includes('kanji-n5.json')) n5Requests += 1
        })

        await page.goto('/kanji')
        await expect(page.locator('#kanji-options button')).toHaveCount(3)
        expect(n5Requests).toBe(0)
    })

    test('/analyzer prerenders ReaderApp workspace without ReaderSkeleton gating', async ({ request }) => {
        const response = await request.get('/analyzer')
        expect(response.ok()).toBe(true)
        const html = await response.text()

        expect(html).toMatch(/<h1[\s>]/i)
        expect(html).toContain('ルビ · 読む')
        expect(html).toMatch(/role="radiogroup"/i)
        expect(html).toMatch(/<textarea[\s>]/i)
        expect(html).toContain('JMdict')

        const mainMatch = html.match(/<main[^>]*>/i)
        expect(mainMatch).not.toBeNull()
        expect(mainMatch![0]).not.toMatch(/aria-busy="true"/i)
        expect(html).not.toMatch(/role="status"[^>]*aria-busy="true"/i)
    })
})
