import { describe, expect, it, mock } from "bun:test"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { useState } from "react"
import { MobileWordsetModal } from "./mobile-wordset-modal"

const baseProps = {
    open: true,
    title: "Download word list",
    message: "This downloads the word list (~2MB).",
    progress: null as number | null,
    onCancel: () => {},
    onConfirm: () => {},
    confirmLabel: "Download",
    cancelLabel: "Cancel",
}

describe("MobileWordsetModal", () => {
    it("exposes dialog ARIA attributes and data-testid when open", () => {
        render(<MobileWordsetModal {...baseProps} />)

        const dialog = screen.getByRole("dialog", { name: "Download word list" })
        expect(dialog).toHaveAttribute("data-testid", "mobile-wordset-modal")
        expect(dialog).toHaveAttribute("aria-modal", "true")
        expect(dialog).toHaveAttribute("aria-labelledby")
        expect(dialog).toHaveAttribute("aria-describedby")
        expect(dialog).toHaveAccessibleDescription("This downloads the word list (~2MB).")
    })

    it("dismisses on Escape when cancelDisabled is false and blocks Escape when cancelDisabled is true", () => {
        const onCancelEnabled = mock()
        const { rerender } = render(<MobileWordsetModal {...baseProps} onCancel={onCancelEnabled} cancelDisabled={false} />)

        fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" })
        expect(onCancelEnabled).toHaveBeenCalledTimes(1)

        const onCancelBlocked = mock()
        rerender(<MobileWordsetModal {...baseProps} onCancel={onCancelBlocked} cancelDisabled={true} />)

        fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" })
        expect(onCancelBlocked).not.toHaveBeenCalled()
    })

    it("exposes progressbar ARIA attributes for determinate and indeterminate states", () => {
        const { rerender } = render(
            <MobileWordsetModal {...baseProps} busy={true} statusMessage="Downloading…" progress={45} />
        )

        const determinate = screen.getByRole("progressbar")
        expect(determinate).toHaveAttribute("aria-valuemin", "0")
        expect(determinate).toHaveAttribute("aria-valuemax", "100")
        expect(determinate).toHaveAttribute("aria-valuenow", "45")
        expect(determinate).toHaveAttribute("aria-labelledby")

        rerender(
            <MobileWordsetModal {...baseProps} busy={true} statusMessage="Saving…" progress={null} />
        )

        const indeterminate = screen.getByRole("progressbar")
        expect(indeterminate).toHaveAttribute("aria-valuemin", "0")
        expect(indeterminate).toHaveAttribute("aria-valuemax", "100")
        expect(indeterminate).not.toHaveAttribute("aria-valuenow")
    })

    it("moves focus inside when opened and restores focus to the trigger when closed", async () => {
        function Harness() {
            const [open, setOpen] = useState(false)
            return (
                <div>
                    <button type="button" onClick={() => setOpen(true)}>Open modal</button>
                    <MobileWordsetModal {...baseProps} open={open} onCancel={() => setOpen(false)} />
                </div>
            )
        }

        render(<Harness />)
        const trigger = screen.getByRole("button", { name: "Open modal" })
        trigger.focus()
        fireEvent.click(trigger)

        const dialog = screen.getByRole("dialog")
        expect(dialog.contains(document.activeElement)).toBe(true)

        fireEvent.keyDown(dialog, { key: "Escape" })
        expect(screen.queryByRole("dialog")).toBeNull()
        await waitFor(() => {
            expect(document.activeElement).toBe(trigger)
        })
    })
})
