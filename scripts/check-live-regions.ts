import path from "node:path"
import ts from "typescript"

export interface LiveRegionDiagnostic {
  code: "live-region-wraps-interactive" | "inline-live-region"
  severity: "error" | "warning"
  file: string
  line: number
  message: string
}

export interface LiveRegionAnalysisOptions {
  /** Complete source inventory, keyed by repository-relative filename. */
  files: Readonly<Record<string, string>>
}

const LIVE_REGION_PROVIDER_FILE = "src/components/ui/live-region.tsx"
// Full-page error boundaries (app/error.tsx, app/global-error.tsx) render outside LiveAnnouncerProvider.
const ALLOWED_INTERACTIVE_ALERT_FILES = new Set(["src/components/error-state-card.tsx"])
const INTERACTIVE_TAGS = new Set(["button", "Button", "a", "Link", "IconButton", "ToggleChip", "input", "select", "textarea"])
const JSX_PATTERN = /\.[cm]?[jt]sx$/

const slash = (value: string) => value.replaceAll("\\", "/")
const isTestFile = (file: string) => file.includes("/__tests__/") || /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(file)

function tagNameOf(tagName: ts.JsxTagNameExpression): string {
  if (ts.isIdentifier(tagName)) return tagName.text
  if (ts.isPropertyAccessExpression(tagName)) return tagName.name.text
  return tagName.getText()
}

function exprContainsString(node: ts.Node, targets: ReadonlySet<string>): string | undefined {
  if (ts.isStringLiteralLike(node) && targets.has(node.text)) return node.text
  let found: string | undefined
  ts.forEachChild(node, child => {
    if (!found) found = exprContainsString(child, targets)
  })
  return found
}

interface LiveRoleInfo {
  role: "alert" | "status"
  dynamic: boolean
}

const LIVE_ROLES = new Set(["alert", "status"])
const LIVE_POLITENESS = new Set(["polite", "assertive"])

function getLiveRole(attributes: ts.JsxAttributes): LiveRoleInfo | undefined {
  for (const prop of attributes.properties) {
    if (!ts.isJsxAttribute(prop) || !ts.isIdentifier(prop.name) || prop.name.text !== "role") continue
    const init = prop.initializer
    if (!init) continue
    if (ts.isStringLiteral(init) && LIVE_ROLES.has(init.text)) {
      return { role: init.text as "alert" | "status", dynamic: false }
    }
    if (ts.isJsxExpression(init) && init.expression) {
      const matched = exprContainsString(init.expression, LIVE_ROLES)
      if (matched) return { role: matched as "alert" | "status", dynamic: true }
    }
  }
  return undefined
}

function hasAriaLive(attributes: ts.JsxAttributes): boolean {
  for (const prop of attributes.properties) {
    if (!ts.isJsxAttribute(prop) || !ts.isIdentifier(prop.name) || prop.name.text !== "aria-live") continue
    const init = prop.initializer
    if (!init) continue
    if (ts.isStringLiteral(init) && LIVE_POLITENESS.has(init.text)) return true
    if (ts.isJsxExpression(init) && init.expression && exprContainsString(init.expression, LIVE_POLITENESS)) return true
  }
  return false
}

function isConditionallyRendered(node: ts.Node): boolean {
  let current: ts.Node | undefined = node.parent
  while (current) {
    if (
      ts.isFunctionDeclaration(current) ||
      ts.isFunctionExpression(current) ||
      ts.isArrowFunction(current) ||
      ts.isMethodDeclaration(current)
    ) {
      return false
    }
    if (ts.isConditionalExpression(current) || ts.isIfStatement(current) || ts.isCaseClause(current)) {
      return true
    }
    if (
      ts.isBinaryExpression(current) &&
      (current.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ||
        current.operatorToken.kind === ts.SyntaxKind.BarBarToken ||
        current.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken)
    ) {
      return true
    }
    current = current.parent
  }
  return false
}

function containsInteractiveControl(element: ts.JsxElement): boolean {
  let found = false
  const visit = (node: ts.Node) => {
    if (found) return
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      if (INTERACTIVE_TAGS.has(tagNameOf(node.tagName))) {
        found = true
        return
      }
    }
    ts.forEachChild(node, visit)
  }
  for (const child of element.children) visit(child)
  return found
}

/** Analyze TSX/JSX source files for unsafe conditional live regions and inline live regions. */
export function analyzeLiveRegions({ files }: LiveRegionAnalysisOptions): LiveRegionDiagnostic[] {
  const diagnostics: LiveRegionDiagnostic[] = []

  for (const [rawFile, text] of Object.entries(files)) {
    const file = slash(rawFile)
    if (!JSX_PATTERN.test(file) || isTestFile(file) || file === LIVE_REGION_PROVIDER_FILE) continue

    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
    const lineOf = (node: ts.Node) => source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1

    const visit = (node: ts.Node) => {
      if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
        const opening = ts.isJsxElement(node) ? node.openingElement : node
        const roleInfo = getLiveRole(opening.attributes)
        const ariaLive = hasAriaLive(opening.attributes)

        if (roleInfo) {
          const wrapsInteractive = ts.isJsxElement(node) && containsInteractiveControl(node)
          const conditional = roleInfo.dynamic || isConditionallyRendered(node)
          if (wrapsInteractive && conditional && !ALLOWED_INTERACTIVE_ALERT_FILES.has(file)) {
            diagnostics.push({
              code: "live-region-wraps-interactive",
              severity: "error",
              file,
              line: lineOf(opening),
              message: `Conditional or dynamic role="${roleInfo.role}" must not wrap interactive controls; route announcements through useAnnounce() instead.`,
            })
          } else {
            diagnostics.push({
              code: "inline-live-region",
              severity: "warning",
              file,
              line: lineOf(opening),
              message: `Inline role="${roleInfo.role}" found outside ${LIVE_REGION_PROVIDER_FILE}; prefer root useAnnounce() for transient status messages.`,
            })
          }
        } else if (ariaLive) {
          diagnostics.push({
            code: "inline-live-region",
            severity: "warning",
            file,
            line: lineOf(opening),
            message: `Inline aria-live region found outside ${LIVE_REGION_PROVIDER_FILE}; prefer root useAnnounce() for transient status messages.`,
          })
        }
      }
      ts.forEachChild(node, visit)
    }

    visit(source)
  }

  return diagnostics.sort(
    (a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.code.localeCompare(b.code),
  )
}

/** Scan app/ and src/ in the repository for live-region guard violations. */
export function checkLiveRegions(rootDir = process.cwd()): LiveRegionDiagnostic[] {
  const root = path.resolve(rootDir)
  const files: Record<string, string> = {}
  for (const directory of ["app", "src"]) {
    const dirPath = path.join(root, directory)
    if (!ts.sys.directoryExists(dirPath)) continue
    for (const file of ts.sys.readDirectory(dirPath, [".tsx", ".jsx"], ["**/node_modules/**", "**/.next/**"])) {
      files[slash(path.relative(root, file))] = ts.sys.readFile(file) ?? ""
    }
  }
  return analyzeLiveRegions({ files })
}

if (import.meta.main) {
  const diagnostics = checkLiveRegions()
  const errors = diagnostics.filter(d => d.severity === "error")
  const warnings = diagnostics.filter(d => d.severity === "warning")

  for (const d of warnings) {
    console.warn(`WARN  ${d.file}:${d.line} [${d.code}] ${d.message}`)
  }
  for (const d of errors) {
    console.error(`ERROR ${d.file}:${d.line} [${d.code}] ${d.message}`)
  }

  if (errors.length > 0) {
    process.exitCode = 1
  } else {
    console.log(`Live-region guard passed (0 errors, ${warnings.length} warnings).`)
  }
}
