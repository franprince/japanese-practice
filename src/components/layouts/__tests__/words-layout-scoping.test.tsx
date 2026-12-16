import fs from "node:fs"
import path from "node:path"
import { afterEach, describe, expect, it } from "bun:test"
import { act, render, screen, waitFor } from "@testing-library/react"
import { toast } from "sonner"
import ts from "typescript"
import { I18nProvider } from "@/lib/i18n"
import { ThemeProvider } from "@/lib/theme"
import WordsLayout from "../../../../app/words/layout"

const REPO_ROOT = path.resolve(import.meta.dir, "../../../..")

function parseLayoutFile(relativePath: string) {
  const fullPath = path.join(REPO_ROOT, relativePath)
  const sourceText = fs.readFileSync(fullPath, "utf8")
  const sourceFile = ts.createSourceFile(fullPath, sourceText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)

  const moduleSpecifiers: string[] = []
  const importedNames: string[] = []
  const jsxTagNames: string[] = []

  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteralLike(node.moduleSpecifier)) {
      moduleSpecifiers.push(node.moduleSpecifier.text)
      const bindings = node.importClause?.namedBindings
      if (bindings && ts.isNamedImports(bindings)) {
        for (const element of bindings.elements) {
          importedNames.push(element.propertyName?.text ?? element.name.text)
        }
      }
      if (node.importClause?.name) {
        importedNames.push(node.importClause.name.text)
      }
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const arg = node.arguments[0]
      if (arg && ts.isStringLiteralLike(arg)) {
        moduleSpecifiers.push(arg.text)
      }
    } else if (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) {
      jsxTagNames.push(node.tagName.getText(sourceFile))
    }
    ts.forEachChild(node, visit)
  }

  visit(sourceFile)
  return { moduleSpecifiers, importedNames, jsxTagNames }
}

afterEach(() => {
  toast.dismiss()
  localStorage.clear()
  document.documentElement.removeAttribute("data-theme")
})

describe("RootLayout and WordsLayout scoping", () => {
  it("does not import or render CacheInvalidator, Toaster, sonner, or wordsets in app/layout.tsx", () => {
    const { moduleSpecifiers, importedNames, jsxTagNames } = parseLayoutFile("app/layout.tsx")

    for (const specifier of moduleSpecifiers) {
      expect(specifier).not.toBe("sonner")
      expect(specifier).not.toBe("@/components/cache-invalidator")
      expect(specifier).not.toBe("@/components/ui/sonner")
      expect(specifier).not.toStartWith("@/lib/japanese/wordsets")
    }

    expect(importedNames).not.toContain("CacheInvalidator")
    expect(importedNames).not.toContain("Toaster")
    expect(jsxTagNames).not.toContain("CacheInvalidator")
    expect(jsxTagNames).not.toContain("Toaster")
  })

  it("imports and mounts both CacheInvalidator and Toaster in app/words/layout.tsx", () => {
    const { moduleSpecifiers, importedNames, jsxTagNames } = parseLayoutFile("app/words/layout.tsx")

    expect(moduleSpecifiers).toContain("@/components/cache-invalidator")
    expect(moduleSpecifiers).toContain("@/components/ui/sonner")
    expect(importedNames).toContain("CacheInvalidator")
    expect(importedNames).toContain("Toaster")
    expect(jsxTagNames).toContain("CacheInvalidator")
    expect(jsxTagNames).toContain("Toaster")
  })

  it("renders children and mounts a theme-synced Toaster inside WordsLayout", async () => {
    localStorage.setItem("theme", "notebook-dark")

    const { unmount } = render(
      <ThemeProvider>
        <I18nProvider initialLang="en">
          <WordsLayout>
            <div>Words practice content</div>
          </WordsLayout>
        </I18nProvider>
      </ThemeProvider>,
    )

    expect(screen.getByText("Words practice content")).toBeTruthy()

    act(() => {
      toast("Dictionary update check")
    })

    await waitFor(() => {
      const toaster = document.querySelector("[data-sonner-toaster]")
      expect(toaster).not.toBeNull()
      expect(toaster?.getAttribute("data-theme")).toBe("dark")
    })

    unmount()
  })
})
