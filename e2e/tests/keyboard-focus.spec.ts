import { test, expect } from '../fixtures'
import { mockWordset, kanji } from '../fixtures/practice'
import type { Locator, Page } from '@playwright/test'

const THEMES = ['notebook', 'notebook-dark', 'notebook-indigo', 'midnight'] as const

type FocusAudit = {
    tag: string
    id: string
    testId: string | null
    outlineStyle: string
    outlineWidth: number
    outlineOffset: number
    outlineColor: string
    backgroundColor: string
    contrast: number
    clippedBy: string | null
}

async function applyTheme(page: Page, theme: (typeof THEMES)[number]) {
    await page.addInitScript((value) => {
        localStorage.setItem('theme', value)
    }, theme)
}

async function focusViaKeyboard(page: Page, target: Locator) {
    // Establish keyboard modality so :focus-visible matches when focusing the target.
    await page.keyboard.press('Tab')
    await target.focus()
    await expect(target).toBeFocused()
}

async function inspectFocusedElement(page: Page): Promise<FocusAudit> {
    return page.evaluate(() => {
        const canvas = document.createElement('canvas')
        canvas.width = 1
        canvas.height = 1
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!

        const parseRgba = (color: string): [number, number, number, number] | null => {
            if (!color || color === 'transparent') return [0, 0, 0, 0]
            ctx.clearRect(0, 0, 1, 1)
            ctx.fillStyle = color
            ctx.fillRect(0, 0, 1, 1)
            const data = ctx.getImageData(0, 0, 1, 1).data
            return [data[0] ?? 0, data[1] ?? 0, data[2] ?? 0, (data[3] ?? 255) / 255]
        }

        const toLinear = (channel: number) => {
            const s = channel / 255
            return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
        }

        const luminance = ([r, g, b]: [number, number, number]) =>
            0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b)

        const contrastRatio = (c1: [number, number, number], c2: [number, number, number]) => {
            const l1 = luminance(c1)
            const l2 = luminance(c2)
            return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
        }

        const resolveOpaqueBackground = (start: Element | null): [number, number, number] => {
            let current: Element | null = start
            while (current) {
                const bg = parseRgba(getComputedStyle(current).backgroundColor)
                if (bg && bg[3] >= 0.9) return [bg[0], bg[1], bg[2]]
                current = current.parentElement
            }
            return [255, 255, 255]
        }

        const el = document.activeElement as HTMLElement | null
        if (!el) throw new Error('No activeElement')

        const style = getComputedStyle(el)
        const outlineWidth = parseFloat(style.outlineWidth) || 0
        const outlineOffset = parseFloat(style.outlineOffset) || 0
        const outlineRgba = parseRgba(style.outlineColor) ?? [0, 0, 0, 1]
        // Outer outlines sit over the parent's background; inset outlines sit over the element's own background.
        const bgRgb = resolveOpaqueBackground(outlineOffset < 0 ? el : el.parentElement)
        const contrast = contrastRatio([outlineRgba[0], outlineRgba[1], outlineRgba[2]], bgRgb)

        // Check whether an ancestor with overflow: hidden/clip clips the focus outline box.
        let clippedBy: string | null = null
        const rect = el.getBoundingClientRect()
        const outward = Math.max(0, outlineOffset + outlineWidth)
        if (outward > 0) {
            const outlineRect = {
                left: rect.left - outward,
                right: rect.right + outward,
                top: rect.top - outward,
                bottom: rect.bottom + outward,
            }
            let ancestor = el.parentElement
            while (ancestor && ancestor !== document.documentElement) {
                const aStyle = getComputedStyle(ancestor)
                const clipsX = aStyle.overflowX === 'hidden' || aStyle.overflowX === 'clip'
                const clipsY = aStyle.overflowY === 'hidden' || aStyle.overflowY === 'clip'
                if (clipsX || clipsY) {
                    const aRect = ancestor.getBoundingClientRect()
                    const clippedX = clipsX && (outlineRect.left < aRect.left - 0.5 || outlineRect.right > aRect.right + 0.5)
                    const clippedY = clipsY && (outlineRect.top < aRect.top - 0.5 || outlineRect.bottom > aRect.bottom + 0.5)
                    if (clippedX || clippedY) {
                        clippedBy = `${ancestor.tagName.toLowerCase()}.${ancestor.className}`
                        break
                    }
                }
                ancestor = ancestor.parentElement
            }
        }

        return {
            tag: el.tagName.toLowerCase(),
            id: el.id,
            testId: el.getAttribute('data-testid'),
            outlineStyle: style.outlineStyle,
            outlineWidth,
            outlineOffset,
            outlineColor: style.outlineColor,
            backgroundColor: `rgb(${bgRgb.join(', ')})`,
            contrast: Number(contrast.toFixed(2)),
            clippedBy,
        }
    })
}

function expectVisibleUnclippedFocus(audit: FocusAudit, label: string) {
    expect(audit.outlineStyle, `${label} should have visible outline-style`).not.toBe('none')
    expect(audit.outlineWidth, `${label} should have outline-width >= 2px`).toBeGreaterThanOrEqual(2)
    expect(audit.clippedBy, `${label} should not be clipped by overflow: hidden`).toBeNull()
    expect(audit.contrast, `${label} should have >= 3:1 outline contrast (${audit.outlineColor} on ${audit.backgroundColor})`).toBeGreaterThanOrEqual(3)
}

test.describe('Keyboard focus visibility and contrast', () => {
    for (const theme of THEMES) {
        test(`shows visible, unclipped >=3:1 focus outlines across routes in ${theme} theme`, async ({ page }) => {
            await applyTheme(page, theme)
            await mockWordset(page)
            await page.route('**/kanji-n*.json', route => route.fulfill({ json: kanji }))

            // /words: language switcher, settings trigger, word answer input, ink-button
            await page.goto('/words')
            await expect(page.locator('#word-answer')).toBeVisible()
            for (const { name, locator } of [
                { name: '.lang-switch button', locator: page.locator('.lang-switch button').first() },
                { name: 'settings-trigger', locator: page.getByTestId('settings-trigger') },
                { name: 'input#word-answer', locator: page.locator('#word-answer') },
                { name: '.ink-button (Skip)', locator: page.getByRole('button', { name: 'Skip', exact: true }) },
            ]) {
                await focusViaKeyboard(page, locator)
                expectVisibleUnclippedFocus(await inspectFocusedElement(page), `${theme} /words ${name}`)
            }

            // /dates: date answer input and action button
            await page.goto('/dates')
            await expect(page.locator('#date-answer')).toBeVisible()
            await focusViaKeyboard(page, page.locator('#date-answer'))
            expectVisibleUnclippedFocus(await inspectFocusedElement(page), `${theme} /dates input#date-answer`)

            // /numbers: keypad button and settings trigger
            await page.goto('/numbers')
            await expect(page.locator('#number-pad button').first()).toBeVisible()
            await focusViaKeyboard(page, page.locator('#number-pad button').first())
            expectVisibleUnclippedFocus(await inspectFocusedElement(page), `${theme} /numbers .pad-key`)

            // /kanji: choice card and settings trigger
            await page.goto('/kanji')
            await expect(page.locator('#kanji-options button').first()).toBeVisible()
            await focusViaKeyboard(page, page.locator('#kanji-options button').first())
            expectVisibleUnclippedFocus(await inspectFocusedElement(page), `${theme} /kanji .choice-card`)

            // /reader (redirects to /analyzer): seg-switch, JapaneseTextarea, and LanguagePicker
            await page.goto(`/reader?q=${encodeURIComponent('私は昨日、図書館で日本語の本を読んでいました。')}`)
            await expect(page).toHaveURL(/\/analyzer/)
            const textarea = page.getByRole('textbox', { name: 'Text to read' })
            await expect(textarea).toBeVisible({ timeout: 30_000 })

            for (const { name, locator } of [
                { name: '.seg-switch button (first)', locator: page.locator('.seg-switch button').first() },
                { name: '.seg-switch button (last)', locator: page.locator('.seg-switch button').last() },
                { name: 'JapaneseTextarea', locator: textarea },
            ]) {
                await focusViaKeyboard(page, locator)
                expectVisibleUnclippedFocus(await inspectFocusedElement(page), `${theme} /reader ${name}`)
            }

            const combobox = page.getByRole('combobox', { name: 'Other language' })
            await expect(combobox).toBeVisible({ timeout: 30_000 })
            await focusViaKeyboard(page, combobox)
            expectVisibleUnclippedFocus(await inspectFocusedElement(page), `${theme} /reader LanguagePicker`)
        })
    }

    test('preserves unfocused notebook visual styling without border, radius, or shadow regressions', async ({ page }) => {
        await applyTheme(page, 'notebook')
        await mockWordset(page)
        await page.goto('/words')
        await expect(page.locator('#word-answer')).toBeVisible()

        // Blur any auto-focused input so we check unfocused styling.
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())

        const styles = await page.evaluate(() => {
            const card = document.querySelector('.ink-card')!
            const button = document.querySelector('[data-testid="settings-trigger"]')!
            const answer = document.querySelector('#word-answer')!
            const langSwitch = document.querySelector('.lang-switch')!
            const langFirst = langSwitch.firstElementChild!
            const langLast = langSwitch.lastElementChild!

            const cs = (el: Element) => getComputedStyle(el)
            return {
                card: { borderRadius: cs(card).borderRadius, boxShadow: cs(card).boxShadow, borderTopWidth: cs(card).borderTopWidth },
                button: { borderRadius: cs(button).borderRadius, boxShadow: cs(button).boxShadow },
                answer: { borderTopWidth: cs(answer).borderTopWidth, borderBottomWidth: cs(answer).borderBottomWidth, borderRadius: cs(answer).borderRadius, boxShadow: cs(answer).boxShadow },
                langSwitch: { overflow: cs(langSwitch).overflow, borderRadius: cs(langSwitch).borderRadius, gap: cs(langSwitch).gap },
                langFirst: { borderTopLeftRadius: cs(langFirst).borderTopLeftRadius, borderBottomLeftRadius: cs(langFirst).borderBottomLeftRadius },
                langLast: { borderTopRightRadius: cs(langLast).borderTopRightRadius, borderBottomRightRadius: cs(langLast).borderBottomRightRadius },
            }
        })

        expect(styles.card.borderRadius).toBe('16px')
        expect(styles.card.borderTopWidth).toBe('1px')
        expect(styles.card.boxShadow).not.toBe('none')

        expect(styles.button.borderRadius).toBe('10px')
        expect(styles.button.boxShadow).not.toBe('none')

        expect(styles.answer.borderTopWidth).toBe('0px')
        expect(styles.answer.borderBottomWidth).toBe('2px')
        expect(styles.answer.borderRadius).toBe('0px')
        expect(styles.answer.boxShadow).toBe('none')

        expect(styles.langSwitch.overflow).toBe('visible')
        expect(styles.langSwitch.borderRadius).toBe('9999px')
        expect(styles.langSwitch.gap).toBe('0px')
        expect(styles.langFirst.borderTopLeftRadius).toBe('9999px')
        expect(styles.langLast.borderTopRightRadius).toBe('9999px')

        // Open practice settings dialog and verify unfocused notebook dialog styling
        await page.getByTestId('settings-trigger').click()
        const dialog = page.getByRole('dialog', { name: 'Practice Settings', exact: true })
        await expect(dialog).toBeVisible()
        const dialogStyles = await dialog.evaluate((el) => {
            const s = getComputedStyle(el)
            return { borderRadius: s.borderRadius, boxShadow: s.boxShadow }
        })
        expect(dialogStyles.borderRadius).toBe('20px')
        expect(dialogStyles.boxShadow).not.toBe('none')
    })

    test('retains visible focus outlines under forced-colors: active emulation', async ({ page }) => {
        await page.emulateMedia({ forcedColors: 'active' })
        await applyTheme(page, 'notebook')
        await mockWordset(page)
        await page.goto('/words')
        await expect(page.locator('#word-answer')).toBeVisible()

        for (const locator of [
            page.locator('.lang-switch button').first(),
            page.getByTestId('settings-trigger'),
            page.locator('#word-answer'),
            page.getByRole('button', { name: 'Skip', exact: true }),
        ]) {
            await focusViaKeyboard(page, locator)
            const audit = await inspectFocusedElement(page)
            expect(audit.outlineStyle).not.toBe('none')
            expect(audit.outlineWidth).toBeGreaterThanOrEqual(2)
        }
    })
})
