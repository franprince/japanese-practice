import { describe, expect, it, mock } from "bun:test"
import { act, fireEvent, render, screen } from "@testing-library/react"
import { WordsSettingsOverlay } from "./words-settings-overlay"
import { I18nProvider } from "@/lib/i18n"
import en from "@/locales/en.json"
import type { CharacterGroup } from "@/lib/japanese/words"

const filter = { selectedGroups: ["a"], minLength: 3, maxLength: 6 }
const groups: CharacterGroup[] = [{ id: "a", label: "Vowels", labelJp: "母音", type: "hiragana", characters: ["あ"] }]
const base = { mode: "hiragana" as const, gameType: "characters" as const, playMode: "session" as const, targetCount: 10, filter, characterGroups: groups }

describe("Words settings drafts", () => {
    it("composes batched group and length changes in the same draft", () => {
        const apply = mock()
        const available = [...groups, { ...groups[0]!, id: "b", characters: ["い"] }]
        render(<I18nProvider initialLang="en"><WordsSettingsOverlay {...base} mode="custom" filter={{ ...filter, selectedGroups: [] }} characterGroups={available} open onOpenChange={mock()} onApply={apply} /></I18nProvider>)
        act(() => {
            screen.getByRole("button", { name: "あ" }).click()
            screen.getByRole("button", { name: "い" }).click()
            screen.getByRole("button", { name: "Any" }).click()
        })
        fireEvent.click(screen.getByRole("button", { name: "Save Settings" }))
        expect(apply).toHaveBeenCalledWith("custom", "characters", "session", 10, {
            selectedGroups: ["a", "b"], minLength: 1, maxLength: 100,
        })
    })
    it("preserves group toggles and emits a copied filter", () => {
        const apply = mock()
        const customFilter = { ...filter, selectedGroups: [] }
        render(<I18nProvider initialLang="en"><WordsSettingsOverlay {...base} mode="custom" filter={customFilter} open onOpenChange={mock()} onApply={apply} /></I18nProvider>)

        fireEvent.click(screen.getByRole("button", { name: "あ" }))
        fireEvent.click(screen.getByRole("button", { name: "Save Settings" }))

        expect(apply).toHaveBeenCalledWith("custom", "characters", "session", 10, { ...filter })
        expect(apply.mock.calls[0]?.[4]).not.toBe(filter)
    })

    it("keeps session targets and length presets in the draft", () => {
        const apply = mock()
        render(<I18nProvider initialLang="en"><WordsSettingsOverlay {...base} mode="custom" open onOpenChange={mock()} onApply={apply} /></I18nProvider>)

        fireEvent.click(screen.getByRole("button", { name: "Infinite" }))
        fireEvent.click(screen.getByRole("button", { name: "Any" }))
        fireEvent.click(screen.getByRole("button", { name: "Save Settings" }))

        expect(apply).toHaveBeenCalledWith("custom", "characters", "infinite", 10, { ...filter, minLength: 1, maxLength: 100 })
    })

    it("hides length controls for Guess while retaining session controls", () => {
        render(<I18nProvider initialLang="en"><WordsSettingsOverlay {...base} open onOpenChange={mock()} onApply={mock()} /></I18nProvider>)

        fireEvent.click(screen.getByRole("radio", { name: /multiple choice/i }))

        expect(screen.queryByText("Character Length")).toBeNull()
        expect(screen.queryByRole("button", { name: "Infinite" })).toBeTruthy()
        expect(screen.queryByRole("button", { name: "Session" })).toBeTruthy()
    })

    it("keeps open edits across prop/group updates and applies one draft", () => {
        const apply = mock()
        const close = mock()
        const ui = (characterGroups: CharacterGroup[]) => <I18nProvider initialLang="en"><WordsSettingsOverlay {...base} open onOpenChange={close} onApply={apply} characterGroups={characterGroups} /></I18nProvider>
        const { rerender } = render(ui([]))
        fireEvent.click(screen.getByRole("button", { name: "20" }))
        rerender(ui(groups))
        fireEvent.click(screen.getByRole("button", { name: "Save Settings" }))
        expect(apply).toHaveBeenCalledTimes(1)
        expect(apply).toHaveBeenCalledWith("hiragana", "characters", "session", 20, filter)
        expect(close).toHaveBeenCalledWith(false)
    })
    it("discards a closed draft and initializes the next opening with the latest committed settings", () => {
        const apply = mock()
        const ui = (open: boolean, targetCount: number) => <I18nProvider initialLang="en"><WordsSettingsOverlay {...base} open={open} targetCount={targetCount} onOpenChange={mock()} onApply={apply} /></I18nProvider>
        const { rerender } = render(ui(true, 10))
        fireEvent.click(screen.getByRole("button", { name: "50" }))
        rerender(ui(false, 10))
        expect(screen.queryByRole("dialog")).toBeNull()
        expect(apply).not.toHaveBeenCalled()
        rerender(ui(true, 5))
        fireEvent.click(screen.getByRole("button", { name: "Save Settings" }))
        expect(apply).toHaveBeenCalledWith("hiragana", "characters", "session", 5, filter)
    })
    it("reveals advanced filters only for Custom and retains filter edits", () => {
        const apply = mock()
        render(<I18nProvider initialLang="en"><WordsSettingsOverlay {...base} open onOpenChange={mock()} onApply={apply} /></I18nProvider>)
        expect(screen.queryByRole("button", { name: /deselect all/i })).toBeNull()
        fireEvent.click(screen.getByRole("radio", { name: /custom/i }))
        expect(screen.getByRole("heading", { level: 2, name: "Practice Settings" })).toBeVisible()
        expect(screen.getByRole("heading", { level: 3, name: "Advanced options" })).toBeVisible()
        fireEvent.click(screen.getByRole("button", { name: /deselect all/i }))
        expect(screen.getByRole("button", { name: "Save Settings" })).toBeDisabled()
        fireEvent.click(screen.getByRole("button", { name: "Select all" }))
        fireEvent.click(screen.getByRole("button", { name: "Any" }))
        fireEvent.click(screen.getByRole("button", { name: "Save Settings" }))
        expect(apply).toHaveBeenCalledWith("custom", "characters", "session", 10, { ...filter, minLength: 1, maxLength: 100 })
    })

    it("shows restartNotice only when hasActiveSession is true and a subject setting changed", () => {
        const { rerender } = render(
            <I18nProvider initialLang="en">
                <WordsSettingsOverlay {...base} open onOpenChange={mock()} onApply={mock()} hasActiveSession={false} />
            </I18nProvider>,
        )
        fireEvent.click(screen.getByRole("radio", { name: /katakana/i }))
        expect(screen.queryByText(en["practice.restartNotice"])).toBeNull()

        rerender(
            <I18nProvider initialLang="en">
                <WordsSettingsOverlay {...base} open onOpenChange={mock()} onApply={mock()} hasActiveSession />
            </I18nProvider>,
        )
        expect(screen.getByText(en["practice.restartNotice"])).toBeTruthy()

        // Reverting subject change and only editing pacing hides the notice
        fireEvent.click(screen.getByRole("radio", { name: /hiragana/i }))
        fireEvent.click(screen.getByRole("button", { name: "20" }))
        fireEvent.click(screen.getByRole("button", { name: "Infinite" }))
        expect(screen.queryByText(en["practice.restartNotice"])).toBeNull()
    })

    it("shows restartNotice for pacing edits that restart an active session", () => {
        const { unmount } = render(
            <I18nProvider initialLang="en">
                <WordsSettingsOverlay {...base} open onOpenChange={mock()} onApply={mock()} hasActiveSession reviewing />
            </I18nProvider>,
        )
        expect(screen.queryByText(en["practice.restartNotice"])).toBeNull()
        fireEvent.click(screen.getByRole("button", { name: "20" }))
        expect(screen.getByText(en["practice.restartNotice"])).toBeTruthy()
        unmount()

        render(
            <I18nProvider initialLang="en">
                <WordsSettingsOverlay {...base} playMode="infinite" open onOpenChange={mock()} onApply={mock()} hasActiveSession />
            </I18nProvider>,
        )
        expect(screen.queryByText(en["practice.restartNotice"])).toBeNull()
        fireEvent.click(screen.getByRole("button", { name: "Session" }))
        expect(screen.getByText(en["practice.restartNotice"])).toBeTruthy()
    })

    it("mounts custom filters directly beneath Subject and before Exercise and Session", () => {
        render(
            <I18nProvider initialLang="en">
                <WordsSettingsOverlay {...base} open onOpenChange={mock()} onApply={mock()} />
            </I18nProvider>,
        )
        fireEvent.click(screen.getByRole("radio", { name: /custom/i }))

        const subjectGroup = screen.getByRole("radiogroup", { name: en["practice.subject"] })
        const advancedHeading = screen.getByRole("heading", { level: 3, name: en["practice.advanced"] })
        const formatGroup = screen.getByRole("radiogroup", { name: en["practice.format"] })
        const sessionHeading = screen.getByRole("heading", { level: 3, name: en["practice.length"] })

        expect(subjectGroup.compareDocumentPosition(advancedHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
        expect(advancedHeading.compareDocumentPosition(formatGroup) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
        expect(formatGroup.compareDocumentPosition(sessionHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })

    it("smoothly scrolls FilterSection into view when switching to Custom while open", () => {
        const scrollSpy = mock()
        const originalScrollIntoView = HTMLElement.prototype.scrollIntoView
        HTMLElement.prototype.scrollIntoView = scrollSpy
        try {
            const { unmount } = render(
                <I18nProvider initialLang="en">
                    <WordsSettingsOverlay {...base} mode="custom" open onOpenChange={mock()} onApply={mock()} />
                </I18nProvider>,
            )
            expect(scrollSpy).not.toHaveBeenCalled()
            unmount()

            render(
                <I18nProvider initialLang="en">
                    <WordsSettingsOverlay {...base} mode="hiragana" open onOpenChange={mock()} onApply={mock()} />
                </I18nProvider>,
            )
            fireEvent.click(screen.getByRole("radio", { name: /custom/i }))
            expect(scrollSpy).toHaveBeenCalledTimes(1)
            expect(scrollSpy).toHaveBeenCalledWith({ behavior: "smooth", block: "start" })
        } finally {
            HTMLElement.prototype.scrollIntoView = originalScrollIntoView
        }
    })

    it("places the empty-selection alert above the length slider and kana grids", () => {
        render(
            <I18nProvider initialLang="en">
                <WordsSettingsOverlay
                    {...base}
                    mode="custom"
                    filter={{ ...filter, selectedGroups: [] }}
                    open
                    onOpenChange={mock()}
                    onApply={mock()}
                />
            </I18nProvider>,
        )

        const dialog = screen.getByRole("dialog")
        const alertRegion = dialog.querySelector('[role="alert"]')
        expect(alertRegion).not.toBeNull()
        expect(alertRegion?.textContent).toContain(en.selectGroupsHint)

        const lengthHeading = screen.getByRole("heading", { level: 4, name: en["settings.characterLength"] })
        const kanaButton = screen.getByRole("button", { name: "あ" })

        expect(alertRegion!.compareDocumentPosition(lengthHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
        expect(alertRegion!.compareDocumentPosition(kanaButton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
        expect(screen.getByRole("button", { name: "Save Settings" })).toBeDisabled()
    })
})
