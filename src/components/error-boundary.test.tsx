import { afterEach, describe, expect, it, mock, spyOn } from "bun:test"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { I18nProvider } from "@/lib/i18n"
import { ThemeProvider } from "@/lib/theme"
import ErrorPage from "../../app/error"
import GlobalError from "../../app/global-error"
import NotFoundPage from "../../app/not-found"
import { ErrorBoundary } from "./error-boundary"
import { DefaultErrorStateCard } from "./error-state-card"
import en from "@/locales/en.json"

afterEach(() => {
  cleanup()
  localStorage.clear()
})

function ThrowingChild({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error("Simulated render crash")
  }
  return <div>Recovered content</div>
}

describe("DefaultErrorStateCard without an I18nProvider", () => {
  it("falls back to the English catalog copy", () => {
    render(<DefaultErrorStateCard onRetry={() => {}} />)

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(en["error.title"])
    expect(screen.getByText(en["error.kicker"])).toBeInTheDocument()
    expect(screen.getByText(en["error.description"])).toBeInTheDocument()
    expect(screen.getByRole("button", { name: en["error.retry"] })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: en["error.backHome"] })).toBeInTheDocument()
  })
})

describe("ErrorBoundary", () => {
  it("renders children normally when no error is thrown", () => {
    render(
      <ErrorBoundary>
        <ThrowingChild shouldThrow={false} />
      </ErrorBoundary>,
    )

    expect(screen.getByText("Recovered content")).toBeInTheDocument()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  it("renders default fallback with role='alert', logs via console.error, and recovers on reset", () => {
    const consoleErrorSpy = spyOn(console, "error").mockImplementation(() => {})
    const onError = mock()
    const onReset = mock()

    let shouldThrow = true
    function ToggleableThrower() {
      if (shouldThrow) {
        throw new Error("Simulated render crash")
      }
      return <div>Recovered content</div>
    }

    try {
      render(
        <ErrorBoundary onError={onError} onReset={onReset}>
          <ToggleableThrower />
        </ErrorBoundary>,
      )

      const alert = screen.getByRole("alert")
      expect(alert).toBeInTheDocument()
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
        "Something interrupted your practice.",
      )
      expect(consoleErrorSpy).toHaveBeenCalled()
      expect(onError).toHaveBeenCalledTimes(1)

      shouldThrow = false
      const retryButton = screen.getByRole("button", { name: "Try again" })
      fireEvent.click(retryButton)

      expect(onReset).toHaveBeenCalledTimes(1)
      expect(screen.getByText("Recovered content")).toBeInTheDocument()
      expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    } finally {
      consoleErrorSpy.mockRestore()
    }
  })

  it("supports a custom fallback render prop that resets the boundary", () => {
    const consoleErrorSpy = spyOn(console, "error").mockImplementation(() => {})
    let shouldThrow = true
    function ToggleableThrower() {
      if (shouldThrow) {
        throw new Error("Custom failure")
      }
      return <div>Custom recovered</div>
    }

    try {
      render(
        <ErrorBoundary
          fallback={({ error, reset }) => (
            <div role="alert">
              <p>Caught: {error.message}</p>
              <button type="button" onClick={reset}>
                Reload view
              </button>
            </div>
          )}
        >
          <ToggleableThrower />
        </ErrorBoundary>,
      )

      expect(screen.getByRole("alert")).toHaveTextContent("Caught: Custom failure")

      shouldThrow = false
      fireEvent.click(screen.getByRole("button", { name: "Reload view" }))

      expect(screen.getByText("Custom recovered")).toBeInTheDocument()
    } finally {
      consoleErrorSpy.mockRestore()
    }
  })

  it("renders localized default fallback copy when wrapped in I18nProvider and recovers on reset", () => {
    const consoleErrorSpy = spyOn(console, "error").mockImplementation(() => {})
    window.localStorage.removeItem("kana-words-lang")
    let shouldThrow = true
    function ToggleableThrower() {
      if (shouldThrow) {
        throw new Error("Localized render crash")
      }
      return <div>Contenido recuperado</div>
    }

    try {
      render(
        <I18nProvider initialLang="es">
          <ErrorBoundary>
            <ToggleableThrower />
          </ErrorBoundary>
        </I18nProvider>,
      )

      const alert = screen.getByRole("alert")
      expect(alert).toBeInTheDocument()
      expect(alert).toHaveTextContent("Algo salió mal")
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
        "Algo interrumpió tu práctica.",
      )
      expect(screen.getByRole("link", { name: "Volver al inicio" })).toBeInTheDocument()

      shouldThrow = false
      const retryButton = screen.getByRole("button", { name: "Intentar de nuevo" })
      fireEvent.click(retryButton)

      expect(screen.getByText("Contenido recuperado")).toBeInTheDocument()
      expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    } finally {
      window.localStorage.removeItem("kana-words-lang")
      consoleErrorSpy.mockRestore()
    }
  })
})

describe("Error recovery pages localized brand subtitle", () => {
  it("renders localized brand.subtitle on NotFoundPage in en, es, and ja", async () => {
    const cases = [
      { lang: "en" as const, expected: "practice notebook" },
      { lang: "es" as const, expected: "cuaderno de práctica" },
      { lang: "ja" as const, expected: "練習ノート" },
    ]

    for (const { lang, expected } of cases) {
      cleanup()
      render(
        <ThemeProvider>
          <I18nProvider initialLang={lang}>
            <NotFoundPage />
          </I18nProvider>
        </ThemeProvider>,
      )

      await waitFor(() => {
        expect(screen.getByText(expected)).toBeInTheDocument()
      })
    }
  })

  it("renders localized brand.subtitle on ErrorPage in en, es, and ja", async () => {
    const consoleErrorSpy = spyOn(console, "error").mockImplementation(() => {})
    const cases = [
      { lang: "en" as const, expected: "practice notebook" },
      { lang: "es" as const, expected: "cuaderno de práctica" },
      { lang: "ja" as const, expected: "練習ノート" },
    ]

    try {
      for (const { lang, expected } of cases) {
        cleanup()
        render(
          <ThemeProvider>
            <I18nProvider initialLang={lang}>
              <ErrorPage error={new Error("Boom")} reset={() => {}} />
            </I18nProvider>
          </ThemeProvider>,
        )

        await waitFor(() => {
          expect(screen.getByText(expected)).toBeInTheDocument()
        })
      }
    } finally {
      consoleErrorSpy.mockRestore()
    }
  })

  it("renders localized brandSubtitle on GlobalError without I18nProvider", () => {
    const consoleErrorSpy = spyOn(console, "error").mockImplementation(() => {})
    const cases = [
      { lang: "en", expected: "practice notebook" },
      { lang: "es", expected: "cuaderno de práctica" },
      { lang: "ja", expected: "練習ノート" },
    ]

    try {
      for (const { lang, expected } of cases) {
        cleanup()
        localStorage.setItem("kana-words-lang", lang)
        render(<GlobalError error={new Error("Global crash")} reset={() => {}} />)
        expect(screen.getByText(expected)).toBeInTheDocument()
      }
    } finally {
      consoleErrorSpy.mockRestore()
    }
  })
})
