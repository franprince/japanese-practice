import { describe, expect, it, mock, spyOn } from "bun:test"
import { fireEvent, render, screen } from "@testing-library/react"
import { ErrorBoundary } from "./error-boundary"

function ThrowingChild({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error("Simulated render crash")
  }
  return <div>Recovered content</div>
}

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
})
