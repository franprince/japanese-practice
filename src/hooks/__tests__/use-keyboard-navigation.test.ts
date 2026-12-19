import { afterEach, describe, expect, it, mock, spyOn } from "bun:test"
import { act, renderHook } from "@testing-library/react"
import { useKeyboardNavigation } from "../use-keyboard-navigation"

function mountFixture() {
    const root = document.createElement("div")
    root.innerHTML = `
        <header><a href="/">Home</a><button type="button" data-testid="outside-btn">Settings</button></header>
        <div data-game-card="" tabindex="-1">
            <button type="button" data-testid="inside-btn">Option 1</button>
            <input type="text" data-testid="inside-input" />
            <textarea data-testid="inside-textarea"></textarea>
            <select data-testid="inside-select"><option value="1">1</option></select>
            <div contenteditable="true" tabindex="0" data-testid="inside-editable"></div>
        </div>
        <div data-custom-scope="" tabindex="-1">
            <button type="button" data-testid="custom-btn">Custom</button>
        </div>
        <div role="dialog">
            <button type="button" data-testid="dialog-btn">Save</button>
        </div>
    `
    document.body.appendChild(root)
    return {
        root,
        homeLink: root.querySelector('header a[href="/"]') as HTMLAnchorElement,
        outsideBtn: root.querySelector('[data-testid="outside-btn"]') as HTMLButtonElement,
        card: root.querySelector("[data-game-card]") as HTMLDivElement,
        insideBtn: root.querySelector('[data-testid="inside-btn"]') as HTMLButtonElement,
        insideInput: root.querySelector('[data-testid="inside-input"]') as HTMLInputElement,
        insideTextarea: root.querySelector('[data-testid="inside-textarea"]') as HTMLTextAreaElement,
        insideSelect: root.querySelector('[data-testid="inside-select"]') as HTMLSelectElement,
        insideEditable: root.querySelector('[data-testid="inside-editable"]') as HTMLDivElement,
        customBtn: root.querySelector('[data-testid="custom-btn"]') as HTMLButtonElement,
        dialogBtn: root.querySelector('[data-testid="dialog-btn"]') as HTMLButtonElement,
        cleanup: () => root.remove(),
    }
}

describe("useKeyboardNavigation", () => {
    let cleanup: (() => void) | null = null

    afterEach(() => {
        cleanup?.()
        cleanup = null
        ;(document.activeElement as HTMLElement | null)?.blur()
    })

    it("suppresses onDigit when focus is outside [data-game-card] and activates when focus is inside", () => {
        const fixture = mountFixture()
        cleanup = fixture.cleanup
        const onDigit = mock()

        renderHook(() => useKeyboardNavigation({ onDigit }))

        // Focus on document.body
        ;(document.activeElement as HTMLElement | null)?.blur()
        act(() => {
            window.dispatchEvent(new KeyboardEvent("keydown", { key: "1", bubbles: true }))
        })
        expect(onDigit).not.toHaveBeenCalled()

        // Focus on header home link
        fixture.homeLink.focus()
        act(() => {
            fixture.homeLink.dispatchEvent(new KeyboardEvent("keydown", { key: "2", bubbles: true }))
        })
        expect(onDigit).not.toHaveBeenCalled()

        // Focus on outside button
        fixture.outsideBtn.focus()
        act(() => {
            fixture.outsideBtn.dispatchEvent(new KeyboardEvent("keydown", { key: "3", bubbles: true }))
        })
        expect(onDigit).not.toHaveBeenCalled()

        // Focus on the [data-game-card] container itself (tabIndex=-1)
        fixture.card.focus()
        act(() => {
            fixture.card.dispatchEvent(new KeyboardEvent("keydown", { key: "4", bubbles: true }))
        })
        expect(onDigit).toHaveBeenCalledTimes(1)
        expect(onDigit).toHaveBeenLastCalledWith("4")

        // Focus on an interactive button inside [data-game-card]
        fixture.insideBtn.focus()
        act(() => {
            fixture.insideBtn.dispatchEvent(new KeyboardEvent("keydown", { key: "5", bubbles: true }))
        })
        expect(onDigit).toHaveBeenCalledTimes(2)
        expect(onDigit).toHaveBeenLastCalledWith("5")
    })

    it("never fires onDigit inside editable fields, inside [role=dialog], or with modifier keys", () => {
        const fixture = mountFixture()
        cleanup = fixture.cleanup
        const onDigit = mock()

        renderHook(() => useKeyboardNavigation({ onDigit }))

        for (const editable of [fixture.insideInput, fixture.insideTextarea, fixture.insideSelect, fixture.insideEditable]) {
            editable.focus()
            act(() => {
                editable.dispatchEvent(new KeyboardEvent("keydown", { key: "1", bubbles: true }))
            })
        }
        expect(onDigit).not.toHaveBeenCalled()

        fixture.dialogBtn.focus()
        act(() => {
            fixture.dialogBtn.dispatchEvent(new KeyboardEvent("keydown", { key: "2", bubbles: true }))
        })
        expect(onDigit).not.toHaveBeenCalled()

        fixture.insideBtn.focus()
        act(() => {
            fixture.insideBtn.dispatchEvent(new KeyboardEvent("keydown", { key: "1", ctrlKey: true, bubbles: true }))
            fixture.insideBtn.dispatchEvent(new KeyboardEvent("keydown", { key: "2", metaKey: true, bubbles: true }))
            fixture.insideBtn.dispatchEvent(new KeyboardEvent("keydown", { key: "3", altKey: true, bubbles: true }))
        })
        expect(onDigit).not.toHaveBeenCalled()
    })

    it("supports an optional custom focusScopeSelector", () => {
        const fixture = mountFixture()
        cleanup = fixture.cleanup
        const onDigit = mock()

        renderHook(() => useKeyboardNavigation({ onDigit }, true, "[data-custom-scope]"))

        fixture.insideBtn.focus()
        act(() => {
            fixture.insideBtn.dispatchEvent(new KeyboardEvent("keydown", { key: "1", bubbles: true }))
        })
        expect(onDigit).not.toHaveBeenCalled()

        fixture.customBtn.focus()
        act(() => {
            fixture.customBtn.dispatchEvent(new KeyboardEvent("keydown", { key: "7", bubbles: true }))
        })
        expect(onDigit).toHaveBeenCalledTimes(1)
        expect(onDigit).toHaveBeenLastCalledWith("7")
    })

    it("preserves Enter, Backspace, and Escape behavior outside [data-game-card]", () => {
        const fixture = mountFixture()
        cleanup = fixture.cleanup
        const onEnter = mock()
        const onBackspace = mock()
        const onEscape = mock()

        renderHook(() => useKeyboardNavigation({ onEnter, onBackspace, onEscape }))

        ;(document.activeElement as HTMLElement | null)?.blur()
        act(() => {
            window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
            window.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", bubbles: true }))
            window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
        })

        expect(onEnter).toHaveBeenCalledTimes(1)
        expect(onBackspace).toHaveBeenCalledTimes(1)
        expect(onEscape).toHaveBeenCalledTimes(1)
    })

    it("keeps one window listener across renders and always calls the latest handlers", () => {
        const fixture = mountFixture()
        cleanup = fixture.cleanup
        const addListener = spyOn(window, "addEventListener")
        try {
            const first = mock()
            const latest = mock()
            const { rerender } = renderHook(
                ({ onDigit }: { onDigit?: (digit: string) => void }) => useKeyboardNavigation({ onDigit }),
                { initialProps: { onDigit: undefined as ((digit: string) => void) | undefined } },
            )
            rerender({ onDigit: first })
            rerender({ onDigit: latest })

            // Handlers are read from the latest commit, so the listener is not re-subscribed per render.
            expect(addListener.mock.calls.filter(([type]) => type === "keydown")).toHaveLength(1)

            fixture.card.focus()
            act(() => {
                window.dispatchEvent(new KeyboardEvent("keydown", { key: "2", bubbles: true }))
            })
            expect(first).not.toHaveBeenCalled()
            expect(latest).toHaveBeenCalledWith("2")
        } finally {
            addListener.mockRestore()
        }
    })
})
