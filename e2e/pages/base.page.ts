import { test as base, expect, type Page } from '@playwright/test'

/**
 * Base page class with common utilities
 */
export class BasePage {
    constructor(public page: Page) { }

    async goto(path: string) {
        await this.page.goto(path)
    }

    async waitForPageLoad() {
        await expect(this.page.getByRole('heading', { level: 1 })).toBeVisible()
    }

    /** Practice pages swap the server-rendered first question for a random one once they hydrate. */
    async waitForPracticeReady() {
        await this.waitForPageLoad()
        await expect(this.page.locator('#main-content[data-hydrated]')).toBeAttached()
    }

    async screenshot(name: string) {
        // Capture screenshot as buffer only
        const buffer = await this.page.screenshot({ fullPage: true })

        // Attach buffer to test report
        await base.info().attach(name, {
            body: buffer,
            contentType: 'image/png'
        })
    }
}
