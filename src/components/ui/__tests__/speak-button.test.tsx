import { afterEach, describe, expect, it, mock } from "bun:test"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { I18nProvider } from "@/lib/i18n"
import { LiveAnnouncerProvider } from "../live-region"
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

  it("announces consecutive speech errors via LiveAnnouncerProvider without mounting inline live regions", () => {
    let lastUtterance: { onerror?: (e: { error: string }) => void } | undefined
    const originalSpeechDescriptor = Object.getOwnPropertyDescriptor(window, "speechSynthesis")
    const originalUtteranceDescriptor = Object.getOwnPropertyDescriptor(
      globalThis,
      "SpeechSynthesisUtterance",
    )

    class FakeUtterance {
      text: string
      lang = ""
      rate = 1
      onerror?: (e: { error: string }) => void
      constructor(text: string) {
        this.text = text
      }
    }

    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      writable: true,
      enumerable: true,
      value: {
        cancel: mock(),
        speak: mock((utterance: FakeUtterance) => {
          lastUtterance = utterance
        }),
        getVoices: () => [],
      },
    })
    Object.defineProperty(globalThis, "SpeechSynthesisUtterance", {
      configurable: true,
      writable: true,
      enumerable: true,
      value: FakeUtterance,
    })

    try {
      const { container } = render(
        <I18nProvider initialLang="en">
          <LiveAnnouncerProvider>
            <SpeakButton text="図書館" showLabel />
          </LiveAnnouncerProvider>
        </I18nProvider>,
      )

      const politeSlots = () =>
        Array.from(container.querySelectorAll('[data-live-announcer] [role="status"]')).map(
          slot => slot.textContent,
        )

      const button = screen.getByRole("button", { name: "Listen" })
      fireEvent.click(button)
      act(() => {
        lastUtterance?.onerror?.({ error: "synthesis-failed" })
      })

      const inlineStatuses = Array.from(container.querySelectorAll('[role="status"]')).filter(
        el => !el.closest("[data-live-announcer]"),
      )
      expect(inlineStatuses).toHaveLength(0)
      const errorSpan = screen
        .getAllByText("Could not play audio.")
        .find(el => !el.closest("[data-live-announcer]"))
      expect(errorSpan).toBeDefined()
      expect(errorSpan).not.toHaveAttribute("aria-live")
      expect(politeSlots()).toEqual(["Could not play audio.", ""])

      // Trigger a second identical failure and verify slot alternation for re-announcement.
      fireEvent.click(button)
      act(() => {
        lastUtterance?.onerror?.({ error: "synthesis-failed" })
      })
      expect(politeSlots()).toEqual(["", "Could not play audio."])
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
})
