import { spawn } from "node:child_process"
import { access, readFile } from "node:fs/promises"
import { createServer } from "node:net"
import path from "node:path"
import { gzipSync } from "node:zlib"

export const PRERENDERED_ROUTES = [
  { route: "/", htmlFile: "index.html" },
  { route: "/kanji", htmlFile: "kanji.html" },
  { route: "/words", htmlFile: "words.html" },
  { route: "/numbers", htmlFile: "numbers.html" },
  { route: "/dates", htmlFile: "dates.html" },
  { route: "/analyzer", htmlFile: "analyzer.html" },
  { route: "/_not-found", htmlFile: "_not-found.html" },
] as const

const FORBIDDEN_CJK_FAMILIES = [
  "Klee One",
  "Zen Kaku Gothic New",
  "Shippori Mincho",
] as const

// Guard against regressions returning large CJK font stylesheets to <head>.
export const MAX_HEAD_CSS_GZIP_BYTES = 25 * 1024

// Guard against unhashed or unsubsetted bootstrap-injected CJK font stylesheets.
export const VERSIONED_CJK_CSS_HREF_RE = /^\/fonts\/[a-f0-9]{12}\/notebook-cjk\.css$/
export const MAX_BOOTSTRAP_CJK_CSS_GZIP_BYTES = 155 * 1024

const HEAD_RE = /<head\b[^>]*>([\s\S]*?)<\/head>/i
const LINK_TAG_RE = /<link\b[^>]*>/gi
const SCRIPT_TAG_RE = /<script\b[^>]*>([\s\S]*?)<\/script>/gi
const BOOTSTRAP_CJK_HREF_RE = /["'](\/fonts\/[^"']*notebook-cjk\.css)["']/g
const ATTR_RE = /([a-zA-Z0-9_-]+)="([^"]*)"/g

export function extractHeadStylesheetHrefs(html: string): string[] {
  const headMatch = html.match(HEAD_RE)
  const head = headMatch?.[1]
  if (!head) return []
  const hrefs: string[] = []

  for (const tag of head.match(LINK_TAG_RE) ?? []) {
    const attrs: Record<string, string> = {}
    for (const match of tag.matchAll(ATTR_RE)) {
      const key = match[1]
      const value = match[2]
      if (key !== undefined && value !== undefined) {
        attrs[key.toLowerCase()] = value
      }
    }
    if (attrs.rel?.split(/\s+/).includes("stylesheet") && attrs.href) {
      hrefs.push(attrs.href)
    }
  }
  return hrefs
}

export function extractBootstrapCjkStylesheetHrefs(html: string): string[] {
  const headMatch = html.match(HEAD_RE)
  const head = headMatch?.[1]
  if (!head) return []
  const hrefs = new Set<string>()

  for (const scriptMatch of head.matchAll(SCRIPT_TAG_RE)) {
    const scriptBody = scriptMatch[1]
    if (!scriptBody) continue
    for (const hrefMatch of scriptBody.matchAll(BOOTSTRAP_CJK_HREF_RE)) {
      if (hrefMatch[1]) hrefs.add(hrefMatch[1])
    }
  }
  return Array.from(hrefs)
}

export interface RouteCssAudit {
  route: string
  stylesheets: string[]
  rawBytes: number
  gzipBytes: number
  bootstrapCjkHrefs: string[]
  bootstrapCjkRawBytes: number
  bootstrapCjkGzipBytes: number
  violations: string[]
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath)
    return true
  } catch {
    return false
  }
}

async function getFreePort(): Promise<number> {
  return await new Promise((resolve, reject) => {
    const server = createServer()
    server.unref()
    server.on("error", reject)
    server.listen(0, "127.0.0.1", () => {
      const address = server.address()
      if (!address || typeof address === "string") {
        server.close(() => reject(new Error("Could not allocate a free port")))
        return
      }
      const { port } = address
      server.close((err) => (err ? reject(err) : resolve(port)))
    })
  })
}

async function withLocalNextServer<T>(rootDir: string, run: (baseUrl: string) => Promise<T>): Promise<T> {
  const port = await getFreePort()
  const nextBin = path.join(rootDir, "node_modules", "next", "dist", "bin", "next")
  const child = spawn(process.execPath.endsWith("node") ? process.execPath : "node", [
    nextBin,
    "start",
    "--hostname",
    "127.0.0.1",
    "--port",
    String(port),
  ], {
    cwd: rootDir,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, NODE_ENV: "production" },
  })

  let stderr = ""
  child.stderr?.on("data", (chunk: Buffer) => { stderr += chunk.toString("utf8") })

  const baseUrl = `http://127.0.0.1:${port}`
  try {
    const deadline = Date.now() + 20_000
    while (Date.now() < deadline) {
      if (child.exitCode !== null) {
        throw new Error(`Temporary Next.js server exited early (${child.exitCode}): ${stderr}`)
      }
      try {
        const res = await fetch(`${baseUrl}/api/health`)
        if (res.ok) break
      } catch {
        // Server still starting.
      }
      await new Promise((resolve) => setTimeout(resolve, 150))
    }
    return await run(baseUrl)
  } finally {
    child.kill("SIGTERM")
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        child.kill("SIGKILL")
        resolve()
      }, 3_000)
      child.once("exit", () => {
        clearTimeout(timer)
        resolve()
      })
    })
  }
}

export async function auditPrerenderedHeadCss(rootDir = process.cwd()): Promise<RouteCssAudit[]> {
  const appServerDir = path.join(rootDir, ".next", "server", "app")
  const publicFontsDir = path.resolve(rootDir, "public", "fonts")
  const routeHtml = new Map<string, string>()
  const missingRoutes: string[] = []

  for (const { route, htmlFile } of PRERENDERED_ROUTES) {
    const htmlPath = path.join(appServerDir, htmlFile)
    if (await fileExists(htmlPath)) {
      routeHtml.set(route, await readFile(htmlPath, "utf8"))
    } else {
      missingRoutes.push(route)
    }
  }

  if (missingRoutes.length > 0) {
    await withLocalNextServer(rootDir, async (baseUrl) => {
      for (const route of missingRoutes) {
        const targetPath = route === "/_not-found" ? "/__head-css-not-found-probe" : route
        const response = await fetch(`${baseUrl}${targetPath}`)
        routeHtml.set(route, await response.text())
      }
    })
  }

  const results: RouteCssAudit[] = []

  for (const { route } of PRERENDERED_ROUTES) {
    const html = routeHtml.get(route) ?? ""
    const hrefs = extractHeadStylesheetHrefs(html)
    const bootstrapCjkHrefs = extractBootstrapCjkStylesheetHrefs(html)
    const violations: string[] = []
    let rawBytes = 0
    let gzipBytes = 0
    let bootstrapCjkRawBytes = 0
    let bootstrapCjkGzipBytes = 0

    for (const href of hrefs) {
      if (href.includes("/fonts/") || href.includes("notebook-cjk")) {
        violations.push(`Render-blocking CJK font stylesheet link found in <head>: ${href}`)
        continue
      }
      const cleanHref = href.split("?")[0]
      if (!cleanHref || !cleanHref.startsWith("/_next/")) continue
      const assetPath = path.join(rootDir, ".next", cleanHref.slice("/_next/".length))
      const css = await readFile(assetPath)
      rawBytes += css.byteLength
      gzipBytes += gzipSync(css).byteLength

      const cssText = css.toString("utf8")
      for (const family of FORBIDDEN_CJK_FAMILIES) {
        const fontFacePattern = new RegExp(`@font-face\\s*\\{[^}]*font-family\\s*:\\s*['"]?${family}`, "i")
        if (fontFacePattern.test(cssText)) {
          violations.push(`Render-blocking <head> stylesheet ${cleanHref} contains @font-face for "${family}"`)
        }
      }
    }

    if (gzipBytes > MAX_HEAD_CSS_GZIP_BYTES) {
      violations.push(
        `Render-blocking <head> CSS gzipped size ${(gzipBytes / 1024).toFixed(1)} KB exceeds ${(MAX_HEAD_CSS_GZIP_BYTES / 1024).toFixed(1)} KB budget`,
      )
    }

    if (bootstrapCjkHrefs.length === 0) {
      violations.push("Missing bootstrap-injected CJK font stylesheet reference in <head> script")
    } else {
      for (const href of bootstrapCjkHrefs) {
        if (!VERSIONED_CJK_CSS_HREF_RE.test(href)) {
          violations.push(
            `Bootstrap-injected CJK font stylesheet URL must be versioned (/fonts/<12-hex>/notebook-cjk.css), found: ${href}`,
          )
          continue
        }
        const resolvedCssPath = path.resolve(rootDir, "public", href.slice(1))
        const relToFonts = path.relative(publicFontsDir, resolvedCssPath)
        if (relToFonts.startsWith("..") || path.isAbsolute(relToFonts)) {
          violations.push(`Bootstrap-injected CJK font stylesheet escapes public/fonts/: ${href}`)
          continue
        }
        try {
          const css = await readFile(resolvedCssPath)
          const raw = css.byteLength
          const gzip = gzipSync(css).byteLength
          bootstrapCjkRawBytes += raw
          bootstrapCjkGzipBytes += gzip
          if (gzip > MAX_BOOTSTRAP_CJK_CSS_GZIP_BYTES) {
            violations.push(
              `Bootstrap-injected CJK CSS ${href} gzipped size ${(gzip / 1024).toFixed(1)} KB exceeds ${(MAX_BOOTSTRAP_CJK_CSS_GZIP_BYTES / 1024).toFixed(1)} KB budget`,
            )
          }
        } catch {
          violations.push(`Bootstrap-injected CJK font stylesheet file not found at public${href}`)
        }
      }
    }

    results.push({
      route,
      stylesheets: hrefs,
      rawBytes,
      gzipBytes,
      bootstrapCjkHrefs,
      bootstrapCjkRawBytes,
      bootstrapCjkGzipBytes,
      violations,
    })
  }

  return results
}

if (import.meta.main) {
  const audits = await auditPrerenderedHeadCss()
  let hasViolations = false

  for (const audit of audits) {
    const rawKb = (audit.rawBytes / 1024).toFixed(1)
    const gzipKb = (audit.gzipBytes / 1024).toFixed(1)
    const cjkGzipKb = (audit.bootstrapCjkGzipBytes / 1024).toFixed(1)
    console.log(
      `${audit.route.padEnd(12)} ${audit.stylesheets.length} stylesheet(s)  ${rawKb} KB raw / ${gzipKb} KB gzip  (bootstrap CJK: ${cjkGzipKb} KB gzip)`,
    )
    for (const violation of audit.violations) {
      hasViolations = true
      console.error(`  FAIL: ${violation}`)
    }
  }

  if (hasViolations) {
    process.exitCode = 1
  } else {
    console.log(
      "Head CSS audit passed: zero CJK @font-face stylesheets in render-blocking <head>, and bootstrap CJK CSS is versioned and within budget.",
    )
  }
}
