import { describe, expect, it } from "bun:test"
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative, resolve } from "node:path"
import { buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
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

type Rgb = [number, number, number]

interface CssBlock {
  selectors: string[]
  vars: Record<string, string>
}

function parseHex(hex: string): Rgb {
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

function blendRgb(fg: Rgb, bg: Rgb, alpha: number): Rgb {
  return [
    fg[0] * alpha + bg[0] * (1 - alpha),
    fg[1] * alpha + bg[1] * (1 - alpha),
    fg[2] * alpha + bg[2] * (1 - alpha),
  ]
}

function relativeLuminanceRgb([r, g, b]: Rgb): number {
  const linearize = (channel: number) =>
    channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4)
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b)
}

function contrastRatioRgb(colorA: Rgb, colorB: Rgb): number {
  const lumA = relativeLuminanceRgb(colorA)
  const lumB = relativeLuminanceRgb(colorB)
  const lighter = Math.max(lumA, lumB)
  const darker = Math.min(lumA, lumB)
  return (lighter + 0.05) / (darker + 0.05)
}

function contrastRatio(colorA: string, colorB: string): number {
  return contrastRatioRgb(parseHex(colorA), parseHex(colorB))
}

function resolveColorRgb(
  rawValue: string,
  tokens: Record<string, string>,
  backdrop?: Rgb,
  depth = 0,
): Rgb {
  if (depth > 8) {
    throw new Error(`Exceeded token resolution depth for "${rawValue}"`)
  }
  const value = rawValue.trim()

  if (/^#[0-9a-fA-F]{6}$/.test(value)) {
    return parseHex(value)
  }

  const varMatch = /^var\(\s*(--[a-z-]+)\s*\)$/.exec(value)
  if (varMatch?.[1]) {
    const target = tokens[varMatch[1]]
    if (!target) {
      throw new Error(`Unresolved CSS variable "${varMatch[1]}"`)
    }
    return resolveColorRgb(target, tokens, backdrop, depth + 1)
  }

  const mixMatch = /^color-mix\(\s*in\s+srgb\s*,\s*([^,]+?)\s+(\d+(?:\.\d+)?)%\s*,\s*(.+?)\s*\)$/.exec(value)
  if (mixMatch?.[1] && mixMatch[2] && mixMatch[3]) {
    const colorA = resolveColorRgb(mixMatch[1], tokens, backdrop, depth + 1)
    const alpha = parseFloat(mixMatch[2]) / 100
    const rawB = mixMatch[3].trim()
    if (rawB === "transparent") {
      if (!backdrop) {
        throw new Error(`Backdrop required to composite transparent color-mix "${value}"`)
      }
      return blendRgb(colorA, backdrop, alpha)
    }
    const colorB = resolveColorRgb(rawB, tokens, backdrop, depth + 1)
    return blendRgb(colorA, colorB, alpha)
  }

  throw new Error(`Unsupported color expression "${value}"`)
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
    const varRegex = /(--[a-z-]+)\s*:\s*([^;]+)\s*;/g
    let varMatch: RegExpExecArray | null
    while ((varMatch = varRegex.exec(body)) !== null) {
      const name = varMatch[1]
      const raw = varMatch[2]?.trim()
      if (name && raw && (/^#[0-9a-fA-F]{6}$/.test(raw) || raw.startsWith("var(") || raw.startsWith("color-mix("))) {
        vars[name] = /^#[0-9a-fA-F]{6}$/.test(raw) ? raw.toLowerCase() : raw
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

function collectSourceFiles(dir: string): string[] {
  const files: string[] = []
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry)
    const stat = statSync(fullPath)
    if (stat.isDirectory()) {
      if (entry === "__tests__" || entry === "test-utils") continue
      files.push(...collectSourceFiles(fullPath))
    } else if (/\.(ts|tsx)$/.test(entry) && !/\.test\.(ts|tsx)$/.test(entry)) {
      files.push(fullPath)
    }
  }
  return files
}

const repoRoot = resolve(import.meta.dir, "../../../..")
const globalsCssPath = resolve(repoRoot, "app/globals.css")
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

      it("meets WCAG 2.2 SC 1.4.3 (>= 4.5:1) for composited semantic soft-surface tokens over --card and --background", () => {
        const softPairs: Array<[string, string]> = [
          ["--primary-soft-foreground", "--primary-soft"],
          ["--destructive-soft-foreground", "--destructive-soft"],
        ]
        const backdrops = ["--card", "--background"] as const

        for (const [fgToken, bgToken] of softPairs) {
          const fgRaw = requireToken(tokens, fgToken, theme)
          const bgRaw = requireToken(tokens, bgToken, theme)
          for (const backdropToken of backdrops) {
            const backdropRgb = resolveColorRgb(requireToken(tokens, backdropToken, theme), tokens)
            const surfaceRgb = resolveColorRgb(bgRaw, tokens, backdropRgb)
            const fgRgb = resolveColorRgb(fgRaw, tokens, surfaceRgb)
            const ratio = contrastRatioRgb(fgRgb, surfaceRgb)
            expect(
              ratio,
              `${theme}: ${fgToken} (${fgRaw}) on ${bgToken} (${bgRaw}) over ${backdropToken}`,
            ).toBeGreaterThanOrEqual(4.5)
          }
        }
      })

      it("meets WCAG 2.2 SC 1.4.3 (>= 4.5:1) for selected radio options and IME candidate numbers", () => {
        const notebookSelectedBg = resolveColorRgb("color-mix(in srgb, var(--primary) 6%, var(--card))", tokens)
        const fgRgb = resolveColorRgb(requireToken(tokens, "--foreground", theme), tokens)
        const mutedFgRgb = resolveColorRgb(requireToken(tokens, "--muted-foreground", theme), tokens)
        const cardRgb = resolveColorRgb(requireToken(tokens, "--card", theme), tokens)
        const secondaryRgb = resolveColorRgb(requireToken(tokens, "--secondary", theme), tokens)

        expect(
          contrastRatioRgb(fgRgb, notebookSelectedBg),
          `${theme}: --foreground on notebook selected radio surface`,
        ).toBeGreaterThanOrEqual(4.5)
        expect(
          contrastRatioRgb(mutedFgRgb, notebookSelectedBg),
          `${theme}: --muted-foreground sublabel on notebook selected radio surface`,
        ).toBeGreaterThanOrEqual(4.5)

        // IME candidate numbers: unselected (--muted-foreground on --card / --secondary) and selected (--card on --foreground)
        expect(
          contrastRatioRgb(mutedFgRgb, cardRgb),
          `${theme}: .ime-candidate-number unselected on --card`,
        ).toBeGreaterThanOrEqual(4.5)
        expect(
          contrastRatioRgb(mutedFgRgb, secondaryRgb),
          `${theme}: .ime-candidate-number hovered on --secondary`,
        ).toBeGreaterThanOrEqual(4.5)
        expect(
          contrastRatioRgb(cardRgb, fgRgb),
          `${theme}: .ime-candidate-number selected (inherited --card on --foreground)`,
        ).toBeGreaterThanOrEqual(4.5)
      })
    })
  }
})

describe("Button destructive variant and focus ring classes", () => {
  it("pairs bg-destructive with text-destructive-foreground and solid focus ring", () => {
    const classes = buttonVariants({ variant: "destructive" })
    expect(classes).toContain("bg-destructive")
    expect(classes).toContain("text-destructive-foreground")
    expect(classes).toContain("focus-visible:ring-destructive")
    expect(classes).not.toContain("text-white")
    expect(classes).not.toContain("dark:bg-destructive/60")
    expect(classes).not.toContain("focus-visible:ring-ring/50")
    expect(classes).not.toContain("focus-visible:ring-destructive/20")
  })

  it("omits unreachable dark: utility classes across all Button variants, Input, and app/globals.css", () => {
    const variants = ["default", "destructive", "outline", "secondary", "success", "ghost", "link"] as const
    for (const variant of variants) {
      expect(buttonVariants({ variant })).not.toMatch(/\bdark:/)
    }

    const inputElement = Input({})
    expect(inputElement.props.className).not.toMatch(/\bdark:/)
    expect(globalsCss).not.toContain("@custom-variant dark")
  })

  // Without a custom dark variant, Tailwind's default `dark:` compiles to
  // @media (prefers-color-scheme: dark), which follows the OS rather than data-theme.
  it("keeps dark: utilities out of src/ and app/", () => {
    const files = [...collectSourceFiles(resolve(repoRoot, "src")), ...collectSourceFiles(resolve(repoRoot, "app"))]
    const violations: string[] = []
    for (const filePath of files) {
      readFileSync(filePath, "utf8").split("\n").forEach((line, index) => {
        for (const match of line.matchAll(/(?:^|[\s"'`{])((?:[a-z0-9-[\]]+:)*dark:[^\s"'`]+)/g)) {
          violations.push(`${relative(repoRoot, filePath)}:${index + 1} "${match[1]}"`)
        }
      })
    }
    expect(violations).toEqual([])
  })
})

describe("static opacity and attenuated text contrast guard", () => {
  it("rejects non-disabled opacity-60 and attenuated text-muted-foreground/<alpha> classes in src/", () => {
    const srcDir = resolve(repoRoot, "src")
    const files = collectSourceFiles(srcDir)
    const violations: string[] = []

    const opacity60Regex = /(?:^|[\s"'`{])((?:[a-z0-9-[\]]+:)*opacity-60)\b/g
    const mutedAlphaRegex = /(?:placeholder:)?text-muted-foreground\/\d+\b/g

    for (const filePath of files) {
      const content = readFileSync(filePath, "utf8")
      const relPath = relative(repoRoot, filePath)
      const lines = content.split("\n")

      lines.forEach((line, index) => {
        for (const match of line.matchAll(opacity60Regex)) {
          const token = match[1] ?? ""
          if (!token.includes("disabled:")) {
            violations.push(`${relPath}:${index + 1} disallowed "${token}"`)
          }
        }
        for (const match of line.matchAll(mutedAlphaRegex)) {
          violations.push(`${relPath}:${index + 1} disallowed "${match[0]}"`)
        }
      })
    }

    expect(violations).toEqual([])
  })

  it("rejects non-disabled opacity: 0.6 rules and enforces readable IME candidate number colors in app/globals.css", () => {
    const stripped = globalsCss.replace(/\/\*[\s\S]*?\*\//g, "")
    const violations: string[] = []
    const blockRegex = /([^{}]+)\{([^{}]+)\}/g
    let match: RegExpExecArray | null

    while ((match = blockRegex.exec(stripped)) !== null) {
      const selector = match[1]?.trim() ?? ""
      const body = match[2] ?? ""
      if (!selector.includes(":disabled") && /opacity\s*:\s*0?\.6\b/.test(body)) {
        violations.push(`${selector} sets opacity: 0.6`)
      }
    }

    expect(violations).toEqual([])
    expect(globalsCss).toMatch(/\.ime-candidate-number\s*\{[^}]*color:\s*var\(--muted-foreground\)/)
    expect(globalsCss).toMatch(/\.ime-candidate\[aria-selected="true"\]\s+\.ime-candidate-number\s*\{[^}]*color:\s*inherit/)
  })
})
