import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from "bun:test"
import { cleanup, render, screen } from "@testing-library/react"
import { renderToStaticMarkup } from "react-dom/server"
import GlobalError from "../../../app/global-error"

const EXPECTED_BY_LANG = {
  en: {
    pageTitle: "Something went wrong | Nihongo Renshū",
    brandSubtitle: "practice notebook",
  },
  es: {
    pageTitle: "Algo salió mal | Nihongo Renshū",
    brandSubtitle: "cuaderno de práctica",
  },
  ja: {
    pageTitle: "エラー | Nihongo Renshū",
    brandSubtitle: "練習ノート",
  },
} as const

describe("GlobalError document title and localized brand subtitle", () => {
  let consoleErrorSpy: ReturnType<typeof spyOn>

  beforeEach(() => {
    localStorage.clear()
    document.title = ""
    consoleErrorSpy = spyOn(console, "error").mockImplementation(() => {})
  })

  afterEach(() => {
    cleanup()
    localStorage.clear()
    document.title = ""
    consoleErrorSpy.mockRestore()
  })

  for (const lang of ["en", "es", "ja"] as const) {
    it(`renders localized <head><title>, syncs document.title, and shows localized brand subtitle for ${lang}`, () => {
      localStorage.setItem("kana-words-lang", lang)
      const error = new Error("Test root error")
      const reset = mock()
      const expected = EXPECTED_BY_LANG[lang]

      const markup = renderToStaticMarkup(<GlobalError error={error} reset={reset} />)
      expect(markup).toContain(`<head><title>${expected.pageTitle}</title></head>`)
      expect(markup).toContain(`<span>${expected.brandSubtitle}</span>`)

      render(<GlobalError error={error} reset={reset} />)
      expect(document.title).toBe(expected.pageTitle)
      expect(screen.getByText(expected.brandSubtitle)).toBeVisible()
    })
  }

  it("falls back to Spanish title, html lang, and brand subtitle when no language is saved", () => {
    const error = new Error("Missing lang error")
    const reset = mock()

    const markup = renderToStaticMarkup(<GlobalError error={error} reset={reset} />)
    expect(markup).toContain('<html lang="es"')
    expect(markup).toContain(`<head><title>${EXPECTED_BY_LANG.es.pageTitle}</title></head>`)
    expect(markup).toContain(`<span>${EXPECTED_BY_LANG.es.brandSubtitle}</span>`)

    render(<GlobalError error={error} reset={reset} />)
    expect(document.title).toBe(EXPECTED_BY_LANG.es.pageTitle)
    expect(screen.getByText(EXPECTED_BY_LANG.es.brandSubtitle)).toBeVisible()
  })

  it("falls back to Spanish title, html lang, and brand subtitle for an unknown saved language", () => {
    localStorage.setItem("kana-words-lang", "fr")
    const error = new Error("Unknown lang error")
    const reset = mock()

    const markup = renderToStaticMarkup(<GlobalError error={error} reset={reset} />)
    expect(markup).toContain('<html lang="es"')
    expect(markup).toContain(`<head><title>${EXPECTED_BY_LANG.es.pageTitle}</title></head>`)
    expect(markup).toContain(`<span>${EXPECTED_BY_LANG.es.brandSubtitle}</span>`)

    render(<GlobalError error={error} reset={reset} />)
    expect(document.title).toBe(EXPECTED_BY_LANG.es.pageTitle)
    expect(screen.getByText(EXPECTED_BY_LANG.es.brandSubtitle)).toBeVisible()
  })

  it("falls back to Spanish title, html lang, and brand subtitle when localStorage throws", () => {
    const getItemSpy = spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("Storage unavailable")
    })
    const error = new Error("Storage error")
    const reset = mock()

    try {
      const markup = renderToStaticMarkup(<GlobalError error={error} reset={reset} />)
      expect(markup).toContain('<html lang="es"')
      expect(markup).toContain(`<head><title>${EXPECTED_BY_LANG.es.pageTitle}</title></head>`)
      expect(markup).toContain(`<span>${EXPECTED_BY_LANG.es.brandSubtitle}</span>`)

      render(<GlobalError error={error} reset={reset} />)
      expect(document.title).toBe(EXPECTED_BY_LANG.es.pageTitle)
      expect(screen.getByText(EXPECTED_BY_LANG.es.brandSubtitle)).toBeVisible()
    } finally {
      getItemSpy.mockRestore()
    }
  })
})
