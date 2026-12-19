import fs from "node:fs"
import path from "node:path"
import { afterEach, describe, expect, it, spyOn } from "bun:test"
import { act, render, screen, waitFor } from "@testing-library/react"
import { toast } from "sonner"
import ts from "typescript"
import { I18nProvider } from "@/lib/i18n"
import * as wordsets from "@/lib/japanese/wordsets"
import type { WordsetEvent } from "@/lib/japanese/wordsets"
import { ThemeProvider } from "@/lib/theme"
import WordsLayout from "../../../../app/words/layout"
import { loadReadyToaster } from "@/components/cache-invalidator"

const REPO_ROOT = path.resolve(import.meta.dir, "../../../..")

function parseStaticValueImports(relativePath: string) {
  const fullPath = path.join(REPO_ROOT, relativePath)
  const sourceText = fs.readFileSync(fullPath, "utf8")
  const kind = relativePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  const sourceFile = ts.createSourceFile(fullPath, sourceText, ts.ScriptTarget.Latest, true, kind)

  return sourceFile.statements
    .filter(ts.isImportDeclaration)
    .filter(node => !node.importClause?.isTypeOnly)
    .map(node => node.moduleSpecifier)
    .filter(ts.isStringLiteral)
    .map(specifier => specifier.text)
}

function collectNonTestSourceFiles(relativeDir: string): string[] {
  const results: string[] = []
  const rootDir = path.join(REPO_ROOT, relativeDir)

  function walk(dir: string) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (entry.name === "__tests__") continue
        walk(path.join(dir, entry.name))
        continue
      }
      if (!entry.isFile()) continue
      if (!entry.name.endsWith(".ts") && !entry.name.endsWith(".tsx")) continue
      if (entry.name.endsWith(".test.ts") || entry.name.endsWith(".test.tsx")) continue
      results.push(path.relative(REPO_ROOT, path.join(dir, entry.name)).replaceAll("\\", "/"))
    }
  }

  walk(rootDir)
  return results.sort()
}

afterEach(() => {
  toast.dismiss()
  localStorage.clear()
  document.documentElement.removeAttribute("data-theme")
})

describe("RootLayout and WordsLayout scoping", () => {
  it("does not import CacheInvalidator, Toaster, sonner, or wordsets in app/layout.tsx", () => {
    const moduleSpecifiers = parseStaticValueImports("app/layout.tsx")

    for (const specifier of moduleSpecifiers) {
      expect(specifier).not.toBe("sonner")
      expect(specifier).not.toBe("@/components/cache-invalidator")
      expect(specifier).not.toBe("@/components/ui/sonner")
      expect(specifier).not.toStartWith("@/lib/japanese/wordsets")
    }
  })

  it("does not statically import sonner or Toaster in app/words/layout.tsx", () => {
    const moduleSpecifiers = parseStaticValueImports("app/words/layout.tsx")

    for (const specifier of moduleSpecifiers) {
      expect(specifier).not.toBe("sonner")
      expect(specifier).not.toBe("@/components/ui/sonner")
    }
  })

  it("keeps deferred modal, slider, and toast modules out of static route imports", () => {
    expect(parseStaticValueImports("src/hooks/use-wordset-update.ts")).not.toContain("sonner")
    expect(parseStaticValueImports("src/components/cache-invalidator.tsx")).not.toContain("@/components/ui/sonner")
    expect(parseStaticValueImports("src/components/cache-invalidator.tsx")).not.toContain("sonner")

    const wordsPageImports = parseStaticValueImports("app/words/page.tsx")
    expect(wordsPageImports).toContain("@/components/words/words-practice-client")
    expect(wordsPageImports).not.toContain("@/components/words")

    const wordsClientImports = parseStaticValueImports("src/components/words/words-practice-client.tsx")
    expect(wordsClientImports).not.toContain("./words-settings-overlay")
    expect(wordsClientImports).not.toContain("./mobile-wordset-modal")
    expect(wordsClientImports).not.toContain("@/components/game/practice-settings-dialog")

    expect(parseStaticValueImports("src/components/game/practice-settings.tsx")).not.toContain("./practice-settings-dialog")
    expect(parseStaticValueImports("src/components/game/practice-settings-trigger.tsx")).not.toContain("@radix-ui/react-dialog")

    for (const file of [
      "src/components/game/home-review-deck-card.tsx",
      "src/components/game/practice-page-shell.tsx",
      "src/components/words/words-practice-client.tsx",
    ]) {
      for (const specifier of parseStaticValueImports(file)) {
        expect(specifier).not.toContain("review-deck-manager-dialog")
      }
    }
    expect(parseStaticValueImports("src/lib/review-deck.ts")).not.toContain("wanakana")

    const readerAppImports = parseStaticValueImports("src/features/reader/reader-app.tsx")
    expect(readerAppImports).not.toContain("./components/KanjiSheet")
    expect(readerAppImports).not.toContain("./components/KanjiDetails")
    expect(readerAppImports).not.toContain("./components/LyricsView")
    expect(readerAppImports).not.toContain("./components/SentenceView")
    expect(readerAppImports).not.toContain("./components/WordCard")
    expect(readerAppImports).not.toContain("./lib/analyze")
    expect(readerAppImports).not.toContain("./lib/glyph-normalize")
    expect(readerAppImports).not.toContain("./lib/glyph-map")
    expect(readerAppImports).not.toContain("./lib/spotify")
    expect(readerAppImports).not.toContain("./lib/translate")

    const japaneseLibImports = parseStaticValueImports("src/features/reader/lib/japanese.ts")
    expect(japaneseLibImports).not.toContain("./glyph-map")
    expect(japaneseLibImports).not.toContain("./glyph-normalize")

    expect(parseStaticValueImports("src/features/reader/components/KanjiDetails.tsx")).not.toContain("@/components/ui/dialog")
    expect(parseStaticValueImports("src/features/reader/components/KanjiDetails.tsx")).not.toContain("@radix-ui/react-dialog")
  })

  it("does not import words or wordsets modules from app/kanji or src/components/kanji", () => {
    const kanjiFiles = [
      ...collectNonTestSourceFiles("app/kanji"),
      ...collectNonTestSourceFiles("src/components/kanji"),
    ]

    expect(kanjiFiles.length).toBeGreaterThan(0)

    for (const file of kanjiFiles) {
      const moduleSpecifiers = parseStaticValueImports(file)
      for (const specifier of moduleSpecifiers) {
        expect(specifier).not.toBe("@/lib/japanese/words")
        expect(specifier).not.toStartWith("@/lib/japanese/words/")
        expect(specifier).not.toBe("@/lib/japanese/wordsets")
        expect(specifier).not.toStartWith("@/lib/japanese/wordsets/")
      }
    }
  })

  it("renders children without mounting Toaster initially, and mounts a theme-synced Toaster on wordset update events", async () => {
    localStorage.setItem("theme", "notebook-dark")
    let emit: ((event: WordsetEvent) => void) | undefined
    const subscribeSpy = spyOn(wordsets, "subscribeWordsetUpdates").mockImplementation((listener) => {
      emit = listener
      return () => { emit = undefined }
    })

    let unmount: (() => void) | undefined
    try {
      ;({ unmount } = render(
        <ThemeProvider>
          <I18nProvider initialLang="en">
            <WordsLayout>
              <div>Words practice content</div>
            </WordsLayout>
          </I18nProvider>
        </ThemeProvider>,
      ))

      expect(screen.getByText("Words practice content")).toBeTruthy()
      expect(document.querySelector("[data-sonner-toaster]")).toBeNull()

      await act(async () => {
        emit?.({ type: "update-available", lang: "en" })
      })

      await waitFor(() => {
        const toaster = document.querySelector("[data-sonner-toaster]")
        expect(toaster).not.toBeNull()
        expect(toaster?.getAttribute("data-theme")).toBe("dark")
        expect(screen.getByText("Update Available")).toBeTruthy()
      })
    } finally {
      unmount?.()
      subscribeSpy.mockRestore()
    }
  })

  it("renders nothing instead of throwing when the Toaster chunk fails to load", async () => {
    const warn = spyOn(console, "warn").mockImplementation(() => {})
    try {
      const ReadyToaster = await loadReadyToaster(() => Promise.reject(new Error("ChunkLoadError")))
      const onReady = () => {}
      const { container } = render(<ReadyToaster onReady={onReady} />)
      expect(container.innerHTML).toBe("")
      expect(warn).toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }
  })
})
