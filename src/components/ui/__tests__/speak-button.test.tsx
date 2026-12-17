import { afterEach, describe, expect, it, mock } from "bun:test"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { I18nProvider } from "@/lib/i18n"
import { SpeakButton } from "../speak-button"

afterEach(() => {
  cleanup()
})

describe("SpeakButton", () => {
  it("renders a listen button and invokes speechSynthesis when available", () => {
    const cancel = mock()
    const speak = mock()
    const originalSpeechDescriptor = Object.getOwnPropertyDescriptor(window, "speechSynthesis")
    const originalUtteranceDescriptor = Object.getOwnPropertyDescriptor(
      globalThis,
      "SpeechSynthesisUtterance",
    )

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
      writable: true,
      enumerable: true,
      value: { cancel, speak, getVoices: () => [] },
    })
    Object.defineProperty(globalThis, "SpeechSynthesisUtterance", {
      configurable: true,
      writable: true,
      enumerable: true,
      value: FakeUtterance,
    })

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
      if (originalSpeechDescriptor) {
        Object.defineProperty(window, "speechSynthesis", originalSpeechDescriptor)
      } else {
        delete (window as unknown as Record<string, unknown>).speechSynthesis
      }
      if (originalUtteranceDescriptor) {
        Object.defineProperty(globalThis, "SpeechSynthesisUtterance", originalUtteranceDescriptor)
      } else {
        delete (globalThis as unknown as Record<string, unknown>).SpeechSynthesisUtterance
      }
    }
  })

  it("disables the button with a localized no-Japanese-voice label when only non-Japanese voices exist", () => {
    const originalSpeechDescriptor = Object.getOwnPropertyDescriptor(window, "speechSynthesis")

    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      writable: true,
      enumerable: true,
      value: {
        cancel: mock(),
        speak: mock(),
        getVoices: () => [
          { lang: "en-US", name: "English" },
          { lang: "es-ES", name: "Spanish" },
        ],
        addEventListener: mock(),
        removeEventListener: mock(),
      },
    })

    try {
      render(
        <I18nProvider initialLang="en">
          <SpeakButton text="ついたち" showLabel />
        </I18nProvider>,
      )

      const button = screen.getByRole("button", { name: "No Japanese voice installed" })
      expect(button).toBeDisabled()
      expect(button.getAttribute("title")).toBe("No Japanese voice installed")
    } finally {
      if (originalSpeechDescriptor) {
        Object.defineProperty(window, "speechSynthesis", originalSpeechDescriptor)
      } else {
        delete (window as unknown as Record<string, unknown>).speechSynthesis
      }
    }
  })

  it("reacts to voiceschanged events as async voices load", () => {
    const originalSpeechDescriptor = Object.getOwnPropertyDescriptor(window, "speechSynthesis")
    let voices: Array<{ lang: string; name: string }> = []
    const listeners = new Set<() => void>()

    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      writable: true,
      enumerable: true,
      value: {
        cancel: mock(),
        speak: mock(),
        getVoices: () => voices,
        addEventListener: (event: string, listener: () => void) => {
          if (event === "voiceschanged") listeners.add(listener)
        },
        removeEventListener: (event: string, listener: () => void) => {
          if (event === "voiceschanged") listeners.delete(listener)
        },
      },
    })

    const emitVoicesChanged = () => {
      act(() => {
        for (const listener of listeners) listener()
      })
    }

    try {
      const { unmount } = render(
        <I18nProvider initialLang="es">
          <SpeakButton text="きんようび" showLabel />
        </I18nProvider>,
      )

      // Initial empty voice list remains enabled while voices load asynchronously
      expect(screen.getByRole("button", { name: "Escuchar" })).toBeEnabled()

      // Voices load without Japanese -> disables with Spanish localized notice
      voices = [{ lang: "en-US", name: "English" }]
      emitVoicesChanged()
      expect(screen.getByRole("button", { name: "No hay voz japonesa instalada" })).toBeDisabled()

      // Japanese voice (including underscore locale tag) becomes available -> re-enables
      voices = [{ lang: "en-US", name: "English" }, { lang: "ja_JP", name: "Japanese" }]
      emitVoicesChanged()
      expect(screen.getByRole("button", { name: "Escuchar" })).toBeEnabled()

      unmount()
      expect(listeners.size).toBe(0)
    } finally {
      if (originalSpeechDescriptor) {
        Object.defineProperty(window, "speechSynthesis", originalSpeechDescriptor)
      } else {
        delete (window as unknown as Record<string, unknown>).speechSynthesis
      }
    }
  })

  it("disables the button with noSpeech label when speechSynthesis is unsupported", () => {
    const originalSpeechDescriptor = Object.getOwnPropertyDescriptor(window, "speechSynthesis")
    delete (window as unknown as Record<string, unknown>).speechSynthesis

    try {
      render(
        <I18nProvider initialLang="en">
          <SpeakButton text="こんにちは" showLabel />
        </I18nProvider>,
      )

      const button = screen.getByRole("button", { name: "Speech is not available in this browser" })
      expect(button).toBeDisabled()
    } finally {
      if (originalSpeechDescriptor) {
        Object.defineProperty(window, "speechSynthesis", originalSpeechDescriptor)
      }
    }
  })
})
