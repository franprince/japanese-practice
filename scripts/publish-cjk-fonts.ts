import { createHash } from "node:crypto"
import { copyFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import path from "node:path"

export interface CjkFontSpec {
  packageName: string
  slug: string
  family: string
  weights: readonly number[]
  /** Optional static character allowlist used to filter @font-face blocks by unicode-range. */
  allowedChars?: string
  /** If true, omit latin, latin-ext, and cyrillic slices shadowed by Inter Tight / Inter. */
  stripShadowedLatinCyrillic?: boolean
  /** If true, emit only into the core stylesheet (no extended slices). */
  coreOnly?: boolean
}

/**
 * Static allowlist of characters rendered in Shippori Mincho 800 across the app:
 * - `.hanko` stamps: `よくできた` (home), `完` (session summary), `正` (correct result)
 * - `.pad-key-glyph` number pad keys: `一二三四五六七八九十百千万〇` (kanji) and `0123456789` (arabic)
 */
export const SHIPPORI_MINCHO_HANKO_CHARS = "よくできた完正"
export const SHIPPORI_MINCHO_PAD_KEY_CHARS = "一二三四五六七八九十百千万〇0123456789"
export const SHIPPORI_MINCHO_ALLOWED_CHARS = `${SHIPPORI_MINCHO_HANKO_CHARS}${SHIPPORI_MINCHO_PAD_KEY_CHARS}`

export const CJK_FONT_SPECS: readonly CjkFontSpec[] = [
  {
    packageName: "@fontsource/klee-one",
    slug: "klee-one",
    family: "Klee One",
    weights: [400, 600],
    stripShadowedLatinCyrillic: true,
  },
  {
    packageName: "@fontsource/zen-kaku-gothic-new",
    slug: "zen-kaku-gothic-new",
    family: "Zen Kaku Gothic New",
    weights: [400, 500, 700],
    stripShadowedLatinCyrillic: true,
  },
  {
    packageName: "@fontsource/shippori-mincho",
    slug: "shippori-mincho",
    family: "Shippori Mincho",
    weights: [800],
    allowedChars: SHIPPORI_MINCHO_ALLOWED_CHARS,
    coreOnly: true,
  },
] as const

export const NOTEBOOK_CJK_CORE_CSS_FILENAME = "notebook-cjk-core.css"
export const NOTEBOOK_CJK_EXTENDED_CSS_FILENAME = "notebook-cjk-extended.css"
export const DEFAULT_CJK_FONTS_METADATA_REL_PATH = path.join("src", "lib", "theme", "cjk-fonts.generated.ts")

/**
 * Source paths scanned automatically to collect static Japanese characters rendered on
 * non-kanji routes (`/`, `/numbers`, `/dates`, `/_not-found`, error pages) and UI locales.
 */
export const CORE_CJK_SOURCE_TARGETS: readonly string[] = [
  "app/page.tsx",
  "app/layout.tsx",
  "app/not-found.tsx",
  "app/error.tsx",
  "app/global-error.tsx",
  "app/numbers",
  "app/dates",
  "src/components",
  "src/lib/core",
  "src/lib/japanese/numbers",
  "src/lib/japanese/dates",
  "src/lib/seo.ts",
  "src/locales/ja.json",
  "src/locales/en.json",
  "src/locales/es.json",
] as const

const EXCLUDED_CORE_SCAN_SEGMENTS = new Set(["words", "kanji", "analyzer", "wordsets", "reader", "__tests__"])

const FONT_FACE_BLOCK_RE = /@font-face\s*\{[\s\S]*?\}/g
const WOFF2_URL_RE = /url\(\.\/files\/([^)'"]+\.woff2)\)\s*format\(['"]woff2['"]\)/
const UNICODE_RANGE_RE = /unicode-range\s*:\s*([^;]+);/i
const SHADOWED_SUBSET_FILE_RE = /-(?:latin|latin-ext|cyrillic)-\d+-normal\.woff2$/i
const CJK_AND_KANA_CHAR_RE = /[\u3000-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/g
const REGEX_LITERAL_RE = /\/(?![/*])(?:\\.|\[(?:\\.|[^\]\r\n])*\]|[^/\r\n])+\/[gimsuvy]*/g

export type UnicodeRange = readonly [start: number, end: number]

export function isShadowedLatinOrCyrillicFile(fileName: string): boolean {
  return SHADOWED_SUBSET_FILE_RE.test(fileName)
}

export function buildBaseKanaAndPunctuationChars(): string {
  const chars: string[] = []
  // CJK Symbols and Punctuation (U+3000-U+303F)
  for (let cp = 0x3000; cp <= 0x303f; cp++) chars.push(String.fromCodePoint(cp))
  // Assigned Hiragana (U+3041-U+3096, U+3099-U+309F; U+3040, U+3097, U+3098 are unassigned)
  for (let cp = 0x3041; cp <= 0x3096; cp++) chars.push(String.fromCodePoint(cp))
  for (let cp = 0x3099; cp <= 0x309f; cp++) chars.push(String.fromCodePoint(cp))
  // Katakana (U+30A0-U+30FF)
  for (let cp = 0x30a0; cp <= 0x30ff; cp++) chars.push(String.fromCodePoint(cp))
  return chars.join("")
}

async function collectScannableFiles(targetPath: string, files: string[]): Promise<void> {
  let info
  try {
    info = await stat(targetPath)
  } catch {
    return
  }
  if (info.isDirectory()) {
    const entries = await readdir(targetPath)
    entries.sort()
    for (const entry of entries) {
      if (EXCLUDED_CORE_SCAN_SEGMENTS.has(entry)) continue
      await collectScannableFiles(path.join(targetPath, entry), files)
    }
    return
  }
  if (!/\.(ts|tsx|json)$/.test(targetPath)) return
  if (targetPath.includes(".test.")) return
  files.push(targetPath)
}

export function extractCjkCharsFromText(text: string, stripRegexLiterals: boolean): string[] {
  const sanitized = stripRegexLiterals ? text.replace(REGEX_LITERAL_RE, "") : text
  return sanitized.match(CJK_AND_KANA_CHAR_RE) ?? []
}

export async function collectCoreCjkAllowedChars(rootDir = process.cwd()): Promise<string> {
  const codePoints = codePointsFromChars(buildBaseKanaAndPunctuationChars())

  for (const ch of extractCjkCharsFromText(SHIPPORI_MINCHO_ALLOWED_CHARS, false)) {
    const cp = ch.codePointAt(0)
    if (cp !== undefined) codePoints.add(cp)
  }

  const files: string[] = []
  for (const relTarget of CORE_CJK_SOURCE_TARGETS) {
    await collectScannableFiles(path.join(rootDir, relTarget), files)
  }

  for (const filePath of files) {
    const content = await readFile(filePath, "utf8")
    const isCodeFile = filePath.endsWith(".ts") || filePath.endsWith(".tsx")
    for (const ch of extractCjkCharsFromText(content, isCodeFile)) {
      const cp = ch.codePointAt(0)
      if (cp !== undefined) codePoints.add(cp)
    }
  }

  return Array.from(codePoints)
    .sort((a, b) => a - b)
    .map(cp => String.fromCodePoint(cp))
    .join("")
}

export function parseUnicodeRange(rangeValue: string): UnicodeRange[] {
  const ranges: UnicodeRange[] = []
  for (const rawToken of rangeValue.split(",")) {
    const token = rawToken.trim()
    if (!token) continue
    const match = token.match(/^U\+([0-9a-f?]+)(?:-([0-9a-f]+))?$/i)
    if (!match) continue
    const startToken = match[1]
    const endToken = match[2]
    if (!startToken) continue
    if (startToken.includes("?")) {
      const start = Number.parseInt(startToken.replaceAll("?", "0"), 16)
      const end = Number.parseInt(startToken.replaceAll("?", "f"), 16)
      ranges.push([start, end])
    } else {
      const start = Number.parseInt(startToken, 16)
      const end = endToken ? Number.parseInt(endToken, 16) : start
      ranges.push([start, end])
    }
  }
  return ranges
}

export function codePointsFromChars(chars: string): Set<number> {
  const codePoints = new Set<number>()
  for (const ch of chars) {
    const cp = ch.codePointAt(0)
    if (cp !== undefined) codePoints.add(cp)
  }
  return codePoints
}

export function unicodeRangesMatchCodePoint(ranges: readonly UnicodeRange[], codePoint: number): boolean {
  for (const [start, end] of ranges) {
    if (codePoint >= start && codePoint <= end) return true
  }
  return false
}

export const CJK_FONTS_VERSION_PLACEHOLDER = "__CJK_FONTS_VERSION__"

export function computeCjkFontsVersion(
  packages: ReadonlyArray<{ spec: CjkFontSpec; version: string }>,
  coreCssTemplate = "",
  extendedCssTemplate = "",
): string {
  // Font files and CSS are served as immutable, so their URLs must change whenever packages or either emitted CSS change.
  // The scanned allowlist is left out on purpose: hashing it would re-version every font whenever UI copy gains a character.
  return createHash("sha256")
    .update(JSON.stringify(packages.map(({ spec, version }) => [spec, version])))
    .update("\0")
    .update(coreCssTemplate)
    .update("\0")
    .update(extendedCssTemplate)
    .digest("hex")
    .slice(0, 12)
}

export function formatCjkFontsMetadataModule(
  fontsVersion: string,
  coreCssHref: string,
  extendedCssHref: string,
): string {
  return [
    "// Generated by scripts/publish-cjk-fonts.ts. Do not edit manually.",
    `export const NOTEBOOK_CJK_FONTS_VERSION = ${JSON.stringify(fontsVersion)}`,
    `export const NOTEBOOK_CJK_CORE_FONTS_HREF = ${JSON.stringify(coreCssHref)}`,
    `export const NOTEBOOK_CJK_EXTENDED_FONTS_HREF = ${JSON.stringify(extendedCssHref)}`,
    "",
  ].join("\n")
}

export interface TransformResult {
  coreCss: string
  extendedCss: string
  extendedBlocks: string[]
  coreWoff2Files: string[]
  extendedWoff2Files: string[]
  coreRuleCount: number
  extendedRuleCount: number
  matchedCodePoints: Set<number>
}

/**
 * Interleaves @font-face blocks across weights within a font family by slice
 * (`unicode-range`, falling back to index) so identical unicode-range tables
 * appear adjacent within gzip's 32 KB sliding window.
 */
export function interleaveFontFaceBlocks(blocksByWeight: readonly (readonly string[])[]): string[] {
  const buckets = new Map<string, string[]>()
  for (const weightBlocks of blocksByWeight) {
    for (let i = 0; i < weightBlocks.length; i++) {
      const block = weightBlocks[i]
      if (!block) continue
      const rangeMatch = block.match(UNICODE_RANGE_RE)
      const key = rangeMatch?.[1] ? `range:${rangeMatch[1].trim()}` : `index:${i}`
      let bucket = buckets.get(key)
      if (!bucket) {
        bucket = []
        buckets.set(key, bucket)
      }
      bucket.push(block)
    }
  }
  const interleaved: string[] = []
  for (const bucket of buckets.values()) {
    interleaved.push(...bucket)
  }
  return interleaved
}

function normalizeFontFaceBlock(block: string, urlPrefix: string, fileName: string): string {
  let normalized = block.replace(
    /src:\s*[^;]+;/,
    `src: url('${urlPrefix}/${fileName}') format('woff2');`,
  )

  if (/font-display\s*:/.test(normalized)) {
    normalized = normalized.replace(/font-display\s*:\s*[^;]+;/, "font-display: swap;")
  } else {
    normalized = normalized.replace("@font-face {", "@font-face {\n  font-display: swap;")
  }

  return normalized
}

export function transformFontsourceCss(
  rawCss: string,
  urlPrefix: string,
  options: {
    allowedChars?: string
    stripShadowedLatinCyrillic?: boolean
    coreOnly?: boolean
  } = {},
): TransformResult {
  const { allowedChars, stripShadowedLatinCyrillic = false, coreOnly = false } = options
  const blocks = rawCss.match(FONT_FACE_BLOCK_RE) ?? []
  const coreWoff2Files: string[] = []
  const extendedWoff2Files: string[] = []
  const coreBlocks: string[] = []
  const extendedBlocks: string[] = []
  const allowedCodePoints = allowedChars !== undefined ? codePointsFromChars(allowedChars) : undefined
  const matchedCodePoints = new Set<number>()

  for (const block of blocks) {
    const match = block.match(WOFF2_URL_RE)
    const fileName = match?.[1]
    if (!fileName) continue

    if (stripShadowedLatinCyrillic && isShadowedLatinOrCyrillicFile(fileName)) {
      continue
    }

    let isCore = true
    if (allowedCodePoints !== undefined) {
      const rangeMatch = block.match(UNICODE_RANGE_RE)
      if (rangeMatch?.[1]) {
        const ranges = parseUnicodeRange(rangeMatch[1])
        let matched = false
        for (const cp of allowedCodePoints) {
          if (unicodeRangesMatchCodePoint(ranges, cp)) {
            matched = true
            matchedCodePoints.add(cp)
          }
        }
        isCore = matched
      } else {
        for (const cp of allowedCodePoints) matchedCodePoints.add(cp)
        isCore = true
      }
    }

    const normalized = normalizeFontFaceBlock(block, urlPrefix, fileName)
    if (isCore) {
      coreWoff2Files.push(fileName)
      coreBlocks.push(normalized)
    } else if (!coreOnly) {
      extendedWoff2Files.push(fileName)
      extendedBlocks.push(normalized)
    }
  }

  return {
    coreCss: coreBlocks.join("\n"),
    extendedCss: extendedBlocks.join("\n"),
    extendedBlocks,
    coreWoff2Files,
    extendedWoff2Files,
    coreRuleCount: coreBlocks.length,
    extendedRuleCount: extendedBlocks.length,
    matchedCodePoints,
  }
}

export async function publishCjkFonts(
  publicDir: string,
  metadataPath?: string,
  rootDir = process.cwd(),
): Promise<{
  fontsVersion: string
  coreCssHref: string
  extendedCssHref: string
  coreCssPath: string
  extendedCssPath: string
  coreCssBytes: number
  extendedCssBytes: number
  woff2Count: number
  coreRuleCount: number
  extendedRuleCount: number
  ruleCount: number
}> {
  const require = createRequire(import.meta.url)
  const fontsDir = path.join(publicDir, "fonts")
  const coreAllowedChars = await collectCoreCjkAllowedChars(rootDir)

  const packages = await Promise.all(CJK_FONT_SPECS.map(async spec => {
    const manifestPath = require.resolve(`${spec.packageName}/package.json`)
    const { version } = JSON.parse(await readFile(manifestPath, "utf8")) as { version: string }
    return { spec, pkgDir: path.dirname(manifestPath), version }
  }))

  const coreCssParts: string[] = [
    "/* Self-hosted core CJK font faces for notebook themes. Generated by scripts/publish-cjk-fonts.ts. */",
  ]
  const extendedCssParts: string[] = [
    "/* Self-hosted extended CJK font faces for notebook themes. Generated by scripts/publish-cjk-fonts.ts. */",
  ]
  const copies: Array<{ slug: string; source: string; fileName: string }> = []
  let coreRuleCount = 0
  let extendedRuleCount = 0

  for (const { spec, pkgDir } of packages) {
    const copiedFiles = new Set<string>()
    const effectiveAllowedChars = spec.allowedChars ?? coreAllowedChars
    const familyExtendedBlocksByWeight: string[][] = []

    for (const weight of spec.weights) {
      const weightCssPath = path.join(pkgDir, `${weight}.css`)
      const rawCss = await readFile(weightCssPath, "utf8")
      const result = transformFontsourceCss(
        rawCss,
        `/fonts/${CJK_FONTS_VERSION_PLACEHOLDER}/${spec.slug}`,
        {
          allowedChars: effectiveAllowedChars,
          stripShadowedLatinCyrillic: spec.stripShadowedLatinCyrillic,
          coreOnly: spec.coreOnly,
        },
      )
      if (result.coreRuleCount === 0) {
        throw new Error(`No core @font-face woff2 rules found in ${spec.packageName}/${weight}.css`)
      }
      if (!spec.coreOnly && result.extendedRuleCount === 0) {
        throw new Error(`No extended @font-face woff2 rules found in ${spec.packageName}/${weight}.css`)
      }

      const missing = Array.from(codePointsFromChars(effectiveAllowedChars))
        .filter(cp => !result.matchedCodePoints.has(cp))
        .map(cp => String.fromCodePoint(cp))
      if (missing.length > 0) {
        throw new Error(
          `${spec.packageName}/${weight}.css is missing unicode-range coverage for allowed characters: ${missing.join("")}`,
        )
      }

      coreCssParts.push(result.coreCss)
      coreRuleCount += result.coreRuleCount
      if (result.extendedBlocks.length > 0) {
        familyExtendedBlocksByWeight.push(result.extendedBlocks)
        extendedRuleCount += result.extendedRuleCount
      }

      for (const fileName of [...result.coreWoff2Files, ...result.extendedWoff2Files]) {
        if (copiedFiles.has(fileName)) continue
        copiedFiles.add(fileName)
        copies.push({ slug: spec.slug, source: path.join(pkgDir, "files", fileName), fileName })
      }
    }

    if (familyExtendedBlocksByWeight.length > 0) {
      extendedCssParts.push(...interleaveFontFaceBlocks(familyExtendedBlocksByWeight))
    }
  }

  const coreCssTemplate = `${coreCssParts.join("\n")}\n`
  const extendedCssTemplate = `${extendedCssParts.join("\n")}\n`
  const fontsVersion = computeCjkFontsVersion(packages, coreCssTemplate, extendedCssTemplate)
  const coreCssHref = `/fonts/${fontsVersion}/${NOTEBOOK_CJK_CORE_CSS_FILENAME}`
  const extendedCssHref = `/fonts/${fontsVersion}/${NOTEBOOK_CJK_EXTENDED_CSS_FILENAME}`
  const finalCoreCss = coreCssTemplate.replaceAll(CJK_FONTS_VERSION_PLACEHOLDER, fontsVersion)
  const finalExtendedCss = extendedCssTemplate.replaceAll(CJK_FONTS_VERSION_PLACEHOLDER, fontsVersion)

  await rm(fontsDir, { recursive: true, force: true })
  for (const { spec } of packages) {
    await mkdir(path.join(fontsDir, fontsVersion, spec.slug), { recursive: true })
  }
  for (const { slug, source, fileName } of copies) {
    await copyFile(source, path.join(fontsDir, fontsVersion, slug, fileName))
  }
  const totalWoff2 = copies.length

  const coreCssPath = path.join(fontsDir, fontsVersion, NOTEBOOK_CJK_CORE_CSS_FILENAME)
  const tmpCorePath = `${coreCssPath}.tmp`
  await writeFile(tmpCorePath, finalCoreCss, "utf8")
  await rename(tmpCorePath, coreCssPath)

  const extendedCssPath = path.join(fontsDir, fontsVersion, NOTEBOOK_CJK_EXTENDED_CSS_FILENAME)
  const tmpExtendedPath = `${extendedCssPath}.tmp`
  await writeFile(tmpExtendedPath, finalExtendedCss, "utf8")
  await rename(tmpExtendedPath, extendedCssPath)

  if (metadataPath) {
    const metadataContent = formatCjkFontsMetadataModule(fontsVersion, coreCssHref, extendedCssHref)
    let existingContent: string | null = null
    try {
      existingContent = await readFile(metadataPath, "utf8")
    } catch {
      existingContent = null
    }
    if (existingContent !== metadataContent) {
      await mkdir(path.dirname(metadataPath), { recursive: true })
      const tmpMetadataPath = `${metadataPath}.tmp`
      await writeFile(tmpMetadataPath, metadataContent, "utf8")
      await rename(tmpMetadataPath, metadataPath)
    }
  }

  return {
    fontsVersion,
    coreCssHref,
    extendedCssHref,
    coreCssPath,
    extendedCssPath,
    coreCssBytes: Buffer.byteLength(finalCoreCss, "utf8"),
    extendedCssBytes: Buffer.byteLength(finalExtendedCss, "utf8"),
    woff2Count: totalWoff2,
    coreRuleCount,
    extendedRuleCount,
    ruleCount: coreRuleCount + extendedRuleCount,
  }
}

if (import.meta.main) {
  const result = await publishCjkFonts(
    path.join(process.cwd(), "public"),
    path.join(process.cwd(), DEFAULT_CJK_FONTS_METADATA_REL_PATH),
    process.cwd(),
  )
  console.log(
    `Published self-hosted CJK fonts (${result.fontsVersion}): ${result.coreRuleCount} core rules (${(result.coreCssBytes / 1024).toFixed(1)} KB at ${result.coreCssHref}), ${result.extendedRuleCount} extended rules (${(result.extendedCssBytes / 1024).toFixed(1)} KB at ${result.extendedCssHref}), ${result.woff2Count} woff2 slices`,
  )
}
