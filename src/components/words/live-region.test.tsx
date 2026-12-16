import { describe, expect, it, mock } from "bun:test"
import { fireEvent, render, screen } from "@testing-library/react"
import { I18nProvider } from "@/lib/i18n"
import { LiveAnnouncerProvider } from "@/components/ui/live-region"
import type { CharacterGroup } from "@/lib/japanese/words"
import { GameFeedbackSection } from "./game-feedback-section"
import { WordsSettingsOverlay } from "./words-settings-overlay"

function politeSlots(container: HTMLElement) {
  return Array.from(container.querySelectorAll('[data-live-announcer] [role="status"]'))
}

describe("Words live region announcements", () => {
  it("announces GameFeedbackSection once via LiveAnnouncerProvider without inline role=status", () => {
    const { container } = render(
      <I18nProvider initialLang="en">
        <LiveAnnouncerProvider>
          <GameFeedbackSection
            feedback="incorrect"
            displayRomaji="neko"
            currentWord={{ kana: "ねこ", romaji: "neko", type: "hiragana", groups: ["h5", "h2"] }}
            errorDetails={null}
            gameType="words"
            t={(key) => (key === "incorrect" ? "Incorrect" : key === "correctAnswer" ? "Correct answer" : key)}
          />
        </LiveAnnouncerProvider>
      </I18nProvider>,
    )

    const inlineStatuses = Array.from(container.querySelectorAll('[role="status"]')).filter(
      el => !el.closest("[data-live-announcer]"),
    )
    expect(inlineStatuses).toHaveLength(0)
    expect(politeSlots(container).map(slot => slot.textContent)).toContain("Incorrect Correct answer: neko")
  })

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
