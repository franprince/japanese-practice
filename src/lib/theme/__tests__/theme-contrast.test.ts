import { describe, expect, it } from "bun:test"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { buttonVariants } from "@/components/ui/button"
import type { Theme } from "@/types/ui"

const ALL_THEMES: Theme[] = [
  "notebook",
  "daylight",
  "lavender",
  "mint",
  "notebook-dark",
  "notebook-indigo",
  "midnight",
  "sakura",
  "ocean",
  "forest",
  "sunset",
]

interface CssBlock {
  selectors: string[]
  vars: Record<string, string>
}

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim()
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    throw new Error(`Expected 6-digit hex color, got "${hex}"`)
  }
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ]
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHex(hex)
  const linearize = (channel: number) =>
    channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4)
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b)
}

function contrastRatio(colorA: string, colorB: string): number {
  const lumA = relativeLuminance(colorA)
  const lumB = relativeLuminance(colorB)
  const lighter = Math.max(lumA, lumB)
  const darker = Math.min(lumA, lumB)
  return (lighter + 0.05) / (darker + 0.05)
}

function parseThemeBlocks(css: string): CssBlock[] {
  const stripped = css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/@[^{;]+;/g, "")

  const blocks: CssBlock[] = []
  const blockRegex = /([^{}]+)\{([^{}]+)\}/g
  let match: RegExpExecArray | null
  while ((match = blockRegex.exec(stripped)) !== null) {
    const rawSelector = match[1]
    const body = match[2]
    if (!rawSelector || !body) continue
    const selectors = rawSelector.split(",").map((s) => s.trim())
    const vars: Record<string, string> = {}
    const varRegex = /(--[a-z-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g
    let varMatch: RegExpExecArray | null
    while ((varMatch = varRegex.exec(body)) !== null) {
      const name = varMatch[1]
      const value = varMatch[2]
      if (name && value) {
        vars[name] = value.toLowerCase()
      }
    }
    if (Object.keys(vars).length > 0) {
      blocks.push({ selectors, vars })
    }
  }
  return blocks
}

function requireToken(tokens: Record<string, string>, tokenName: string, theme: Theme): string {
  const value = tokens[tokenName]
  if (!value) {
    throw new Error(`Missing token ${tokenName} for theme "${theme}"`)
  }
  return value
}

function resolveThemeTokens(blocks: CssBlock[], theme: Theme): Record<string, string> {
  const resolved: Record<string, string> = {}
  for (const block of blocks) {
    const matches = block.selectors.some(
      (selector) =>
        selector === ":root" ||
        selector === `[data-theme="${theme}"]` ||
        (selector === `[data-theme^="notebook"]` && theme.startsWith("notebook"))
    )
    if (matches) {
      Object.assign(resolved, block.vars)
    }
  }
  return resolved
}

const globalsCssPath = resolve(import.meta.dir, "../../../../app/globals.css")
const globalsCss = readFileSync(globalsCssPath, "utf8")
const themeBlocks = parseThemeBlocks(globalsCss)

describe("theme contrast tokens in app/globals.css", () => {
  for (const theme of ALL_THEMES) {
    describe(`theme "${theme}"`, () => {
      const tokens = resolveThemeTokens(themeBlocks, theme)

      it("meets WCAG 2.2 SC 1.4.11 (>= 3.0:1) for --border, --input, and --ring against --background and --card", () => {
        const pairs: Array<[string, string]> = [
          ["--border", "--background"],
          ["--border", "--card"],
          ["--input", "--background"],
          ["--input", "--card"],
          ["--ring", "--background"],
          ["--ring", "--card"],
        ]

        for (const [fgToken, bgToken] of pairs) {
          const fg = requireToken(tokens, fgToken, theme)
          const bg = requireToken(tokens, bgToken, theme)
          const ratio = contrastRatio(fg, bg)
          expect(ratio, `${theme}: ${fgToken} (${fg}) vs ${bgToken} (${bg})`).toBeGreaterThanOrEqual(3.0)
        }
      })

      it("meets WCAG 2.2 SC 1.4.3 (>= 4.5:1) for text and semantic foreground/background pairs", () => {
        const pairs: Array<[string, string]> = [
          ["--destructive-foreground", "--destructive"],
          ["--muted-foreground", "--background"],
          ["--muted-foreground", "--card"],
          ["--muted-foreground", "--secondary"],
          ["--foreground", "--background"],
          ["--foreground", "--card"],
          ["--primary-foreground", "--primary"],
          ["--accent-foreground", "--accent"],
          ["--destructive", "--background"],
          ["--destructive", "--card"],
          ["--success", "--background"],
          ["--success", "--card"],
        ]

        for (const [fgToken, bgToken] of pairs) {
          const fg = requireToken(tokens, fgToken, theme)
          const bg = requireToken(tokens, bgToken, theme)
          const ratio = contrastRatio(fg, bg)
          expect(ratio, `${theme}: ${fgToken} (${fg}) vs ${bgToken} (${bg})`).toBeGreaterThanOrEqual(4.5)
        }
      })
    })
  }
})

describe("Button destructive variant and focus ring classes", () => {
  it("pairs bg-destructive with text-destructive-foreground and solid focus ring", () => {
    const classes = buttonVariants({ variant: "destructive" })
    expect(classes).toContain("bg-destructive")
    expect(classes).toContain("text-destructive-foreground")
    expect(classes).toContain("focus-visible:outline-destructive")
    expect(classes).not.toContain("text-white")
    expect(classes).not.toContain("dark:bg-destructive/60")
    expect(classes).not.toContain("focus-visible:ring-ring/50")
    expect(classes).not.toContain("focus-visible:ring-destructive/20")
  })
})
