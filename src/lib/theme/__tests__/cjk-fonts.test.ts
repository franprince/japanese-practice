import { afterEach, describe, expect, it } from "bun:test"
import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { gzipSync } from "node:zlib"
import nextConfig from "../../../../next.config.mjs"
import {
  CJK_FONT_SPECS,
  SHIPPORI_MINCHO_ALLOWED_CHARS,
  SHIPPORI_MINCHO_HANKO_CHARS,
  SHIPPORI_MINCHO_PAD_KEY_CHARS,
  codePointsFromChars,
  computeCjkFontsVersion,
  parseUnicodeRange,
  publishCjkFonts,
  unicodeRangesMatchCodePoint,
} from "../../../../scripts/publish-cjk-fonts"
import {
  MAX_BOOTSTRAP_CJK_CSS_GZIP_BYTES,
  PRERENDERED_ROUTES,
  auditPrerenderedHeadCss,
  extractBootstrapCjkStylesheetHrefs,
} from "../../../../scripts/check-head-css"
import { numberPadKeysArabic, numberPadKeysKanji } from "@/lib/japanese/numbers"
import { NOTEBOOK_CJK_FONTS_HREF, NOTEBOOK_CJK_FONTS_VERSION } from "../cjk-fonts.generated"

const tempDirs: string[] = []

async function createTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) await rm(dir, { recursive: true, force: true })
  }
})

describe("publish-cjk-fonts", () => {
  it("keeps the Shippori Mincho static allowlist in sync with .hanko and number pad keys", () => {
    const expectedHanko = "よくできた完正"
    const expectedPadKeys = [
      ...numberPadKeysKanji.map(k => k.char),
      ...numberPadKeysArabic.map(k => k.char),
    ].join("")

    expect(SHIPPORI_MINCHO_HANKO_CHARS).toBe(expectedHanko)
    expect(codePointsFromChars(SHIPPORI_MINCHO_PAD_KEY_CHARS)).toEqual(codePointsFromChars(expectedPadKeys))
    expect(codePointsFromChars(SHIPPORI_MINCHO_ALLOWED_CHARS).size).toBe(31)
  })

  it("writes versioned CSS with 625 rules, 14 Shippori Mincho slices, and full 31-character coverage", async () => {
    const tmpDir = await createTempDir("cjk-fonts-publish-")
    const publicDir = path.join(tmpDir, "public")
    const metadataPath = path.join(tmpDir, "cjk-fonts.generated.ts")

    const result = await publishCjkFonts(publicDir, metadataPath)

    expect(result.fontsVersion).toBe(NOTEBOOK_CJK_FONTS_VERSION)
    expect(result.cssHref).toBe(NOTEBOOK_CJK_FONTS_HREF)
    expect(result.cssHref).toMatch(/^\/fonts\/[a-f0-9]{12}\/notebook-cjk\.css$/)
    expect(result.cssPath).toBe(path.join(publicDir, "fonts", result.fontsVersion, "notebook-cjk.css"))
    expect(result.ruleCount).toBe(625)

    const cssText = await readFile(result.cssPath, "utf8")
    const blocks = cssText.match(/@font-face\s*\{[\s\S]*?\}/g) ?? []
    expect(blocks).toHaveLength(625)

    const kleeBlocks = blocks.filter(block => /font-family:\s*['"]?Klee One['"]?/i.test(block))
    const zenBlocks = blocks.filter(block => /font-family:\s*['"]?Zen Kaku Gothic New['"]?/i.test(block))
    const shipporiBlocks = blocks.filter(block => /font-family:\s*['"]?Shippori Mincho['"]?/i.test(block))

    expect(kleeBlocks).toHaveLength(248)
    expect(zenBlocks).toHaveLength(363)
    expect(shipporiBlocks).toHaveLength(14)

    const shipporiWoff2Files = await readdir(
      path.join(publicDir, "fonts", result.fontsVersion, "shippori-mincho"),
    )
    expect(shipporiWoff2Files).toHaveLength(14)

    // Verify every static character used by .hanko and .pad-key-glyph is covered by Shippori Mincho 800.
    const shipporiRanges = shipporiBlocks.flatMap(block => {
      const rangeMatch = block.match(/unicode-range\s*:\s*([^;]+);/i)
      return rangeMatch?.[1] ? parseUnicodeRange(rangeMatch[1]) : []
    })
    const requiredChars = [
      ..."よくできた完正",
      ...numberPadKeysKanji.map(k => k.char),
      ...numberPadKeysArabic.map(k => k.char),
    ]
    for (const ch of requiredChars) {
      const cp = ch.codePointAt(0)!
      expect(unicodeRangesMatchCodePoint(shipporiRanges, cp)).toBe(true)
    }

    const gzipBytes = gzipSync(Buffer.from(cssText, "utf8")).byteLength
    expect(gzipBytes).toBeLessThanOrEqual(MAX_BOOTSTRAP_CJK_CSS_GZIP_BYTES)

    const generatedModule = await readFile(metadataPath, "utf8")
    expect(generatedModule).toContain(`NOTEBOOK_CJK_FONTS_VERSION = "${result.fontsVersion}"`)
    expect(generatedModule).toContain(`NOTEBOOK_CJK_FONTS_HREF = "${result.cssHref}"`)
  })

  it("changes fontsVersion when the Shippori Mincho character allowlist changes", () => {
    const basePackages = CJK_FONT_SPECS.map(spec => ({ spec, version: "5.3.1" }))
    const modifiedPackages = CJK_FONT_SPECS.map(spec => ({
      spec: spec.slug === "shippori-mincho" ? { ...spec, allowedChars: `${spec.allowedChars}花` } : spec,
      version: "5.3.1",
    }))

    expect(computeCjkFontsVersion(basePackages)).not.toBe(computeCjkFontsVersion(modifiedPackages))
  })

  it("changes fontsVersion when the emitted CSS changes for the same packages", () => {
    const packages = CJK_FONT_SPECS.map(spec => ({ spec, version: "5.3.1" }))
    const css = "@font-face { font-display: swap; }\n"

    expect(computeCjkFontsVersion(packages, css)).toBe(computeCjkFontsVersion(packages, css))
    expect(computeCjkFontsVersion(packages, css)).not.toBe(
      computeCjkFontsVersion(packages, css.replace("swap", "optional")),
    )
  })
})

describe("next.config.mjs CJK font CSS cache headers", () => {
  it("serves versioned CJK CSS as immutable and removes the unhashed revalidation rule", async () => {
    const rules = await nextConfig.headers!()

    expect(rules).toContainEqual({
      source: "/fonts/:version/notebook-cjk.css",
      headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
    })
    expect(rules.some(rule => rule.source === "/fonts/notebook-cjk.css")).toBe(false)
  })
})

describe("check-head-css bootstrap CJK stylesheet audit", () => {
  async function writeFixtureSite(
    rootDir: string,
    bootstrapHref: string,
    cssPayload?: Buffer,
  ) {
    const appDir = path.join(rootDir, ".next", "server", "app")
    await mkdir(appDir, { recursive: true })
    const html = `<!doctype html><html><head><script>(function(){var l=document.createElement("link");l.rel="stylesheet";l.href=${JSON.stringify(bootstrapHref)};document.head.appendChild(l)})()</script></head><body></body></html>`
    for (const { htmlFile } of PRERENDERED_ROUTES) {
      await writeFile(path.join(appDir, htmlFile), html, "utf8")
    }
    if (cssPayload !== undefined) {
      const targetPath = path.join(rootDir, "public", bootstrapHref.slice(1))
      await mkdir(path.dirname(targetPath), { recursive: true })
      await writeFile(targetPath, cssPayload)
    }
  }

  it("extracts bootstrap-injected CJK stylesheet hrefs from head scripts", () => {
    const html = `<html><head><script>l.href="${NOTEBOOK_CJK_FONTS_HREF}"</script></head></html>`
    expect(extractBootstrapCjkStylesheetHrefs(html)).toEqual([NOTEBOOK_CJK_FONTS_HREF])
  })

  it("passes when the bootstrap CJK stylesheet is versioned, exists, and is within budget", async () => {
    const rootDir = await createTempDir("head-css-pass-")
    await writeFixtureSite(rootDir, NOTEBOOK_CJK_FONTS_HREF, Buffer.from("@font-face { font-family: 'Klee One'; }\n"))

    const audits = await auditPrerenderedHeadCss(rootDir)
    expect(audits).toHaveLength(PRERENDERED_ROUTES.length)
    for (const audit of audits) {
      expect(audit.violations).toEqual([])
      expect(audit.bootstrapCjkHrefs).toEqual([NOTEBOOK_CJK_FONTS_HREF])
    }
  })

  it("fails if an unhashed /fonts/notebook-cjk.css URL is reintroduced", async () => {
    const rootDir = await createTempDir("head-css-unhashed-")
    await writeFixtureSite(rootDir, "/fonts/notebook-cjk.css", Buffer.from("/* css */"))

    const audits = await auditPrerenderedHeadCss(rootDir)
    for (const audit of audits) {
      expect(audit.violations.some(v => v.includes("must be versioned"))).toBe(true)
    }
  })

  it("fails if the versioned CJK stylesheet file does not exist under public/fonts/", async () => {
    const rootDir = await createTempDir("head-css-missing-")
    await writeFixtureSite(rootDir, NOTEBOOK_CJK_FONTS_HREF)

    const audits = await auditPrerenderedHeadCss(rootDir)
    for (const audit of audits) {
      expect(audit.violations.some(v => v.includes("file not found"))).toBe(true)
    }
  })

  it("fails if an unsubsetted CJK stylesheet exceeds the gzip budget", async () => {
    const rootDir = await createTempDir("head-css-oversized-")
    // High-entropy pseudo-random bytes so gzipped payload exceeds MAX_BOOTSTRAP_CJK_CSS_GZIP_BYTES.
    const oversized = Buffer.alloc(MAX_BOOTSTRAP_CJK_CSS_GZIP_BYTES + 16 * 1024)
    let state = 0x12345678
    for (let i = 0; i < oversized.length; i++) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      oversized[i] = (state >>> 24) & 0xff
    }
    await writeFixtureSite(rootDir, NOTEBOOK_CJK_FONTS_HREF, oversized)

    const audits = await auditPrerenderedHeadCss(rootDir)
    for (const audit of audits) {
      expect(audit.violations.some(v => v.includes("exceeds"))).toBe(true)
    }
  })
})
