import { describe, expect, it, mock } from "bun:test"
import { fireEvent, render, screen } from "@testing-library/react"
import { I18nProvider } from "@/lib/i18n"
import type { CharacterGroup } from "@/lib/japanese/words"
import { WordsSettingsOverlay } from "./words-settings-overlay"

describe("Words live region announcements", () => {
  it("keeps persistent dialog live regions for FilterSection alert and PracticeSettingsDialog restart notice", () => {
    const groups: CharacterGroup[] = [
      { id: "a", label: "Vowels", labelJp: "母音", type: "hiragana", characters: ["あ"] },
    ]

    render(
      <I18nProvider initialLang="en">
        <WordsSettingsOverlay
          mode="custom"
          gameType="characters"
          playMode="session"
          targetCount={10}
          filter={{ selectedGroups: ["a"], minLength: 1, maxLength: 5 }}
          characterGroups={groups}
          hasActiveSession
          open
          onOpenChange={mock()}
          onApply={mock()}
        />
      </I18nProvider>,
    )

    const dialog = screen.getByRole("dialog")
    const alertRegion = dialog.querySelector('[role="alert"]')
    const statusRegion = dialog.querySelector('footer [role="status"]')
    expect(alertRegion).not.toBeNull()
    expect(alertRegion?.textContent).toBe("")
    expect(statusRegion).not.toBeNull()
    expect(statusRegion?.textContent).toBe("")

    fireEvent.click(screen.getByRole("button", { name: /deselect all/i }))

    expect(alertRegion?.textContent).toContain("Select at least one character group")
    expect(statusRegion?.textContent).toContain("Changing settings starts a new session")
    expect(screen.getByRole("button", { name: "Save Settings" })).toBeDisabled()
  })
})
