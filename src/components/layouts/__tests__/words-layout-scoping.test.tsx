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

  return sourceFile.statements.filter(ts.isImportDeclaration)
    .map(node => node.moduleSpecifier)
    .filter(ts.isStringLiteral)
    .map(specifier => specifier.text)
}

afterEach(() => {
  toast.dismiss()
  localStorage.clear()
  document.documentElement.removeAttribute("data-theme")
})

describe("RootLayout and WordsLayout scoping", () => {
  it("does not import CacheInvalidator, Toaster, sonner, or wordsets in app/layout.tsx", () => {
    const moduleSpecifiers = parseLayoutFile("app/layout.tsx")

    for (const specifier of moduleSpecifiers) {
      expect(specifier).not.toBe("sonner")
      expect(specifier).not.toBe("@/components/cache-invalidator")
      expect(specifier).not.toBe("@/components/ui/sonner")
      expect(specifier).not.toStartWith("@/lib/japanese/wordsets")
    }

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
