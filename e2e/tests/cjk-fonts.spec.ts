import { test, expect } from "@playwright/test"
import { NOTEBOOK_CJK_FONTS_HREF, NOTEBOOK_CJK_FONTS_LINK_ID, THEME_STORAGE_KEY } from "../../src/lib/theme/constants"

const NOTEBOOK_THEMES = ["notebook", "notebook-dark", "notebook-indigo"] as const
const NON_NOTEBOOK_THEMES = ["daylight", "midnight"] as const

test.describe("self-hosted async CJK font loading", () => {
  for (const theme of NON_NOTEBOOK_THEMES) {
    test(`${theme} theme triggers zero CJK font CSS or woff2 requests`, async ({ page }) => {
      await page.addInitScript(
        ({ key, value }) => localStorage.setItem(key, value),
        { key: THEME_STORAGE_KEY, value: theme },
      )

      const fontRequests: string[] = []
      page.on("request", request => {
        const url = new URL(request.url())
        if (url.pathname.startsWith("/fonts/") || /klee|zen-kaku|shippori/i.test(url.pathname)) {
          fontRequests.push(url.pathname)
        }
      })

      await page.goto("/")
      await page.waitForLoadState("networkidle")

      expect(await page.locator("html").getAttribute("data-theme")).toBe(theme)
      expect(await page.locator(`#${NOTEBOOK_CJK_FONTS_LINK_ID}`).count()).toBe(0)
      expect(fontRequests).toEqual([])
    })
  }

  for (const theme of NOTEBOOK_THEMES) {
    test(`${theme} theme loads self-hosted CJK stylesheet asynchronously and applies notebook typefaces`, async ({ page, request }) => {
      // SSR HTML <head> must not contain a render-blocking link to the CJK stylesheet.
      const ssrResponse = await request.get("/")
      expect(ssrResponse.ok()).toBe(true)
      const csp = ssrResponse.headers()["content-security-policy"] ?? ""
      expect(csp).toContain("default-src 'self'")
      expect(csp).toContain("style-src 'self' 'unsafe-inline'")
      expect(csp).not.toContain("fonts.googleapis.com")
      expect(csp).not.toContain("fonts.gstatic.com")
      const ssrHtml = await ssrResponse.text()
      const headHtml = ssrHtml.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? ""
      expect(headHtml).not.toContain(NOTEBOOK_CJK_FONTS_HREF)

      await page.addInitScript(
        ({ key, value }) => localStorage.setItem(key, value),
        { key: THEME_STORAGE_KEY, value: theme },
      )

      const cjkResponses: Array<{ path: string; status: number; cacheControl: string | undefined }> = []
      page.on("response", response => {
        const url = new URL(response.url())
        if (url.pathname.startsWith("/fonts/")) {
          cjkResponses.push({
            path: url.pathname,
            status: response.status(),
            cacheControl: response.headers()["cache-control"],
          })
        }
      })

      await page.goto("/")
      await page.waitForLoadState("networkidle")

      expect(await page.locator("html").getAttribute("data-theme")).toBe(theme)
      expect(await page.locator(`#${NOTEBOOK_CJK_FONTS_LINK_ID}`).count()).toBe(1)

      const cssResponse = cjkResponses.find(r => r.path === NOTEBOOK_CJK_FONTS_HREF)
      expect(cssResponse).toBeDefined()
      expect(cssResponse?.status).toBe(200)
      expect(cssResponse?.cacheControl).toBe("public, max-age=31536000, immutable")

      const woff2Responses = cjkResponses.filter(r => r.path.endsWith(".woff2"))
      expect(woff2Responses.length).toBeGreaterThan(0)
      for (const woff2 of woff2Responses) {
        expect(woff2.status).toBe(200)
        expect(woff2.cacheControl).toBe("public, max-age=31536000, immutable")
      }

      // Verify computed font families on body, .font-hand, and .hanko on home page.
      const homeFonts = await page.evaluate(() => ({
        body: getComputedStyle(document.body).fontFamily,
        fontHand: document.querySelector(".font-hand") ? getComputedStyle(document.querySelector(".font-hand")!).fontFamily : "",
        hanko: document.querySelector(".hanko") ? getComputedStyle(document.querySelector(".hanko")!).fontFamily : "",
      }))
      expect(homeFonts.body).toContain("Zen Kaku Gothic New")
      expect(homeFonts.fontHand).toContain("Klee One")
      if (homeFonts.hanko) {
        expect(homeFonts.hanko).toContain("Shippori Mincho")
      }

      // Verify .pad-key-glyph on /numbers uses Shippori Mincho.
      await page.goto("/numbers")
      await page.waitForLoadState("networkidle")
      const padKeyGlyphFont = await page.evaluate(() => {
        const el = document.querySelector(".pad-key-glyph")
        return el ? getComputedStyle(el).fontFamily : ""
      })
      expect(padKeyGlyphFont).toContain("Shippori Mincho")
    })
  }

  test("switching from daylight to notebook injects the CJK stylesheet once and deduplicates across switches", async ({ page }) => {
    await page.addInitScript(
      ({ key, value }) => localStorage.setItem(key, value),
      { key: THEME_STORAGE_KEY, value: "daylight" },
    )

    const cssRequests: string[] = []
    page.on("request", request => {
      const url = new URL(request.url())
      if (url.pathname === NOTEBOOK_CJK_FONTS_HREF) {
        cssRequests.push(url.pathname)
      }
    })

    await page.goto("/")
    await page.waitForLoadState("networkidle")
    expect(cssRequests).toHaveLength(0)
    expect(await page.locator(`#${NOTEBOOK_CJK_FONTS_LINK_ID}`).count()).toBe(0)

    // Switch to notebook via theme selector popover
    await page.locator(".theme-trigger").click()
    await page.getByRole("dialog").getByRole("button", { name: /notebook|cuaderno/i }).first().click()
    await page.waitForLoadState("networkidle")

    expect(await page.locator("html").getAttribute("data-theme")).toBe("notebook")
    expect(await page.locator(`#${NOTEBOOK_CJK_FONTS_LINK_ID}`).count()).toBe(1)
    expect(cssRequests).toHaveLength(1)

    // Switch to notebook-dark and verify the stylesheet link is deduplicated
    await page.locator(".theme-trigger").click()
    await page.getByRole("dialog").getByRole("button", { name: /notebook dark|cuaderno oscuro/i }).click()
    await page.waitForLoadState("networkidle")

    expect(await page.locator("html").getAttribute("data-theme")).toBe("notebook-dark")
    expect(await page.locator(`#${NOTEBOOK_CJK_FONTS_LINK_ID}`).count()).toBe(1)
    expect(cssRequests).toHaveLength(1)
  })
})
