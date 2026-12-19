import { test, expect } from "@playwright/test"
import {
  NOTEBOOK_CJK_CORE_FONTS_HREF,
  NOTEBOOK_CJK_CORE_FONTS_LINK_ID,
  NOTEBOOK_CJK_EXTENDED_FONTS_HREF,
  NOTEBOOK_CJK_EXTENDED_FONTS_LINK_ID,
  THEME_STORAGE_KEY,
} from "../../src/lib/theme/constants"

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
      expect(await page.locator(`#${NOTEBOOK_CJK_CORE_FONTS_LINK_ID}`).count()).toBe(0)
      expect(await page.locator(`#${NOTEBOOK_CJK_EXTENDED_FONTS_LINK_ID}`).count()).toBe(0)
      expect(fontRequests).toEqual([])
    })
  }

  for (const theme of NOTEBOOK_THEMES) {
    test(`${theme} theme loads core CJK stylesheet on non-kanji routes and extended on kanji routes`, async ({ page, request }) => {
      // SSR HTML <head> must not contain a render-blocking link to either CJK stylesheet.
      const ssrResponse = await request.get("/")
      expect(ssrResponse.ok()).toBe(true)
      const csp = ssrResponse.headers()["content-security-policy"] ?? ""
      expect(csp).toContain("default-src 'self'")
      expect(csp).toContain("style-src 'self' 'unsafe-inline'")
      expect(csp).not.toContain("fonts.googleapis.com")
      expect(csp).not.toContain("fonts.gstatic.com")
      const ssrHtml = await ssrResponse.text()
      const headHtml = ssrHtml.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? ""
      expect(headHtml).not.toMatch(/<link\b[^>]*notebook-cjk/i)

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
      expect(await page.locator(`#${NOTEBOOK_CJK_CORE_FONTS_LINK_ID}`).count()).toBe(1)
      expect(await page.locator(`#${NOTEBOOK_CJK_EXTENDED_FONTS_LINK_ID}`).count()).toBe(0)

      const coreCssResponse = cjkResponses.find(r => r.path === NOTEBOOK_CJK_CORE_FONTS_HREF)
      expect(coreCssResponse).toBeDefined()
      expect(coreCssResponse?.status).toBe(200)
      expect(coreCssResponse?.cacheControl).toBe("public, max-age=31536000, immutable")
      expect(cjkResponses.some(r => r.path === NOTEBOOK_CJK_EXTENDED_FONTS_HREF)).toBe(false)

      const woff2Responses = cjkResponses.filter(r => r.path.endsWith(".woff2"))
      expect(woff2Responses.length).toBeGreaterThan(0)
      for (const woff2 of woff2Responses) {
        expect(woff2.status).toBe(200)
        expect(woff2.cacheControl).toBe("public, max-age=31536000, immutable")
      }

      const fontsLoaded = await page.evaluate(async () => {
        const checks: Array<[string, string]> = [
          ['400 16px "Zen Kaku Gothic New"', "あ"],
          ['400 16px "Klee One"', "あ"],
          ['800 16px "Shippori Mincho"', "よくできた完正一二三四五六七八九十百千万〇0123456789"],
        ]
        const loaded = await Promise.all(checks.map(([face, text]) => document.fonts.load(face, text)))
        return loaded.map(fontFaces => fontFaces.filter(fontFace => fontFace.status === "loaded").length)
      })
      for (const count of fontsLoaded) expect(count).toBeGreaterThan(0)

      // Verify .pad-key-glyph on /numbers uses Shippori Mincho and still does not request extended CSS.
      await page.goto("/numbers")
      await page.waitForLoadState("networkidle")
      expect(await page.locator(`#${NOTEBOOK_CJK_EXTENDED_FONTS_LINK_ID}`).count()).toBe(0)
      const padKeyGlyphFont = await page.evaluate(() => {
        const el = document.querySelector(".pad-key-glyph")
        return el ? getComputedStyle(el).fontFamily : ""
      })
      expect(padKeyGlyphFont).toContain("Shippori Mincho")

      // Navigating to /kanji loads the extended CJK stylesheet asynchronously with immutable cache headers.
      await page.goto("/kanji")
      await page.waitForLoadState("networkidle")
      expect(await page.locator(`#${NOTEBOOK_CJK_CORE_FONTS_LINK_ID}`).count()).toBe(1)
      expect(await page.locator(`#${NOTEBOOK_CJK_EXTENDED_FONTS_LINK_ID}`).count()).toBe(1)
      await expect(page.locator(`#${NOTEBOOK_CJK_EXTENDED_FONTS_LINK_ID}`)).toHaveAttribute("media", "all")
      const extendedCssResponse = cjkResponses.find(r => r.path === NOTEBOOK_CJK_EXTENDED_FONTS_HREF)
      expect(extendedCssResponse).toBeDefined()
      expect(extendedCssResponse?.status).toBe(200)
      expect(extendedCssResponse?.cacheControl).toBe("public, max-age=31536000, immutable")
    })
  }

  test("switching from daylight to notebook on / injects core only, and navigating to /kanji injects extended once", async ({ page }) => {
    await page.addInitScript(
      ({ key, value }) => localStorage.setItem(key, value),
      { key: THEME_STORAGE_KEY, value: "daylight" },
    )

    const coreRequests: string[] = []
    const extendedRequests: string[] = []
    page.on("request", request => {
      const url = new URL(request.url())
      if (url.pathname === NOTEBOOK_CJK_CORE_FONTS_HREF) coreRequests.push(url.pathname)
      if (url.pathname === NOTEBOOK_CJK_EXTENDED_FONTS_HREF) extendedRequests.push(url.pathname)
    })

    await page.goto("/")
    await page.waitForLoadState("networkidle")
    expect(coreRequests).toHaveLength(0)
    expect(extendedRequests).toHaveLength(0)
    expect(await page.locator(`#${NOTEBOOK_CJK_CORE_FONTS_LINK_ID}`).count()).toBe(0)
    expect(await page.locator(`#${NOTEBOOK_CJK_EXTENDED_FONTS_LINK_ID}`).count()).toBe(0)

    // Switch to notebook via theme selector popover
    await page.locator(".theme-trigger").click()
    await page.getByRole("dialog").getByRole("button", { name: /^(notebook grid paper|cuaderno papel)/i }).click()
    await page.waitForLoadState("networkidle")

    expect(await page.locator("html").getAttribute("data-theme")).toBe("notebook")
    expect(await page.locator(`#${NOTEBOOK_CJK_CORE_FONTS_LINK_ID}`).count()).toBe(1)
    expect(await page.locator(`#${NOTEBOOK_CJK_EXTENDED_FONTS_LINK_ID}`).count()).toBe(0)
    expect(coreRequests).toHaveLength(1)
    expect(extendedRequests).toHaveLength(0)

    // Switch to notebook-dark and verify the core stylesheet link is deduplicated
    await page.locator(".theme-trigger").click()
    await page.getByRole("dialog").getByRole("button", { name: /notebook dark|cuaderno oscuro/i }).click()
    await page.waitForLoadState("networkidle")

    expect(await page.locator("html").getAttribute("data-theme")).toBe("notebook-dark")
    expect(await page.locator(`#${NOTEBOOK_CJK_CORE_FONTS_LINK_ID}`).count()).toBe(1)
    expect(coreRequests).toHaveLength(1)
    expect(extendedRequests).toHaveLength(0)

    // Client-side navigation to /kanji injects extended once, and repeat navigation to /words deduplicates it
    await page.getByRole("link", { name: /kanji|漢字/i }).first().click()
    await page.waitForURL("**/kanji")
    await expect(page.locator(`#${NOTEBOOK_CJK_EXTENDED_FONTS_LINK_ID}`)).toHaveCount(1)
    await page.waitForLoadState("networkidle")
    expect(extendedRequests).toHaveLength(1)

    await page.getByRole("link", { name: /r[oō]maji|ローマ字/i }).first().click()
    await page.waitForURL("**/words")
    await page.waitForLoadState("networkidle")
    await expect(page.locator(`#${NOTEBOOK_CJK_EXTENDED_FONTS_LINK_ID}`)).toHaveCount(1)
    expect(extendedRequests).toHaveLength(1)
  })
})
