import { afterEach, describe, expect, it } from "bun:test"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { useRef, useState } from "react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogPortal,
  DialogTitle,
  type DialogFocusTarget,
} from "../dialog"

afterEach(() => {
  cleanup()
})

function DialogHarness({
  unmountTriggerOnOpen = false,
  disableTriggerOnOpen = false,
  useGetterFallback = false,
  includeFallbackButton = false,
  disableFallbackButton = false,
}: {
  unmountTriggerOnOpen?: boolean
  disableTriggerOnOpen?: boolean
  useGetterFallback?: boolean
  includeFallbackButton?: boolean
  disableFallbackButton?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [triggerRemoved, setTriggerRemoved] = useState(false)
  const [triggerDisabled, setTriggerDisabled] = useState(false)
  const fallbackRef = useRef<HTMLButtonElement | null>(null)
  const fallbackFocusTarget: DialogFocusTarget | undefined = includeFallbackButton
    ? useGetterFallback
      ? () => fallbackRef.current
      : fallbackRef
    : undefined

  return (
    <main id="main-content" tabIndex={-1}>
      {!triggerRemoved && (
        <button
          type="button"
          disabled={triggerDisabled}
          onClick={() => {
            setOpen(true)
            if (unmountTriggerOnOpen) setTriggerRemoved(true)
            if (disableTriggerOnOpen) setTriggerDisabled(true)
          }}
        >
          Open dialog
        </button>
      )}
      {includeFallbackButton && (
        <button type="button" ref={fallbackRef} disabled={disableFallbackButton}>
          Fallback action
        </button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogPortal>
          <DialogContent fallbackFocusTarget={fallbackFocusTarget}>
            <DialogTitle>Test dialog</DialogTitle>
            <DialogDescription>Focus return test</DialogDescription>
            <button type="button" onClick={() => setOpen(false)}>
              Close
            </button>
          </DialogContent>
        </DialogPortal>
      </Dialog>
    </main>
  )
}

describe("DialogContent focus restoration", () => {
  it("restores focus to the connected trigger on close", async () => {
    render(<DialogHarness />)

    const trigger = screen.getByRole("button", { name: "Open dialog" })
    trigger.focus()
    fireEvent.click(trigger)

    fireEvent.click(screen.getByRole("button", { name: "Close" }))
    await waitFor(() => {
      expect(document.activeElement === trigger).toBe(true)
    })
  })

  it("moves focus to fallbackFocusTarget ref when the trigger unmounts while open", async () => {
    render(<DialogHarness unmountTriggerOnOpen includeFallbackButton />)

    const trigger = screen.getByRole("button", { name: "Open dialog" })
    trigger.focus()
    fireEvent.click(trigger)

    fireEvent.click(screen.getByRole("button", { name: "Close" }))
    const fallback = screen.getByRole("button", { name: "Fallback action" })
    await waitFor(() => {
      expect(document.activeElement === fallback).toBe(true)
    })
  })

  it("moves focus to fallbackFocusTarget getter when the trigger becomes disabled", async () => {
    render(<DialogHarness disableTriggerOnOpen includeFallbackButton useGetterFallback />)

    const trigger = screen.getByRole("button", { name: "Open dialog" })
    trigger.focus()
    fireEvent.click(trigger)

    fireEvent.click(screen.getByRole("button", { name: "Close" }))
    const fallback = screen.getByRole("button", { name: "Fallback action" })
    await waitFor(() => {
      expect(document.activeElement === fallback).toBe(true)
    })
  })

  it("falls back to #main-content when trigger unmounts and no usable fallbackFocusTarget is provided", async () => {
    render(<DialogHarness unmountTriggerOnOpen includeFallbackButton disableFallbackButton />)

    const trigger = screen.getByRole("button", { name: "Open dialog" })
    trigger.focus()
    fireEvent.click(trigger)

    fireEvent.click(screen.getByRole("button", { name: "Close" }))
    const main = document.getElementById("main-content")
    await waitFor(() => {
      expect(document.activeElement === main).toBe(true)
    })
  })
})
