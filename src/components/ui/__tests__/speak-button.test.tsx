import { afterEach, describe, expect, it, mock } from "bun:test"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { I18nProvider } from "@/lib/i18n"
import { SpeakButton } from "../speak-button"

afterEach(() => {
  cleanup()
})

describe("SpeakButton", () => {
  it("renders a listen button and invokes speechSynthesis when available", () => {
    const cancel = mock()
    const speak = mock()
    const originalSpeech = window.speechSynthesis
    const originalUtterance = globalThis.SpeechSynthesisUtterance

    class FakeUtterance {
      text: string
      lang = ""
      rate = 1
      constructor(text: string) {
        this.text = text
      }
    }

    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: { cancel, speak, getVoices: () => [] },
    })
    ;(globalThis as unknown as Record<string, unknown>).SpeechSynthesisUtterance = FakeUtterance

    try {
      render(
        <I18nProvider initialLang="en">
          <SpeakButton text="図書館" showLabel />
        </I18nProvider>,
      )

      const button = screen.getByRole("button", { name: "Listen" })
      expect(button).toBeEnabled()
      fireEvent.click(button)
      expect(cancel).toHaveBeenCalledTimes(1)
      expect(speak).toHaveBeenCalledTimes(1)
    } finally {
      Object.defineProperty(window, "speechSynthesis", {
        configurable: true,
        value: originalSpeech,
      })
      ;(globalThis as unknown as Record<string, unknown>).SpeechSynthesisUtterance = originalUtterance
    }
  })
})
