import { afterEach, describe, expect, it, mock } from "bun:test"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { I18nProvider } from "@/lib/i18n"
import en from "@/locales/en.json"
import { PracticeSettingsDialog } from "./practice-settings-dialog"

afterEach(() => cleanup())

describe("PracticeSettingsDialog scroll cue", () => {
  it("shows the scroll cue when content overflows and hides it at the bottom", async () => {
    render(
      <I18nProvider initialLang="en">
        <PracticeSettingsDialog open onOpenChange={mock()} onApply={mock()}>
          <div style={{ height: "1200px" }}>Tall content</div>
        </PracticeSettingsDialog>
      </I18nProvider>
    )

    const dialog = screen.getByRole("dialog")
    const scrollContainer = dialog.querySelector(".overflow-y-auto") as HTMLDivElement
    expect(scrollContainer).toBeTruthy()

    Object.defineProperty(scrollContainer, "scrollHeight", { value: 900, configurable: true })
    Object.defineProperty(scrollContainer, "clientHeight", { value: 300, configurable: true })
    Object.defineProperty(scrollContainer, "scrollTop", { value: 0, writable: true, configurable: true })

    await act(async () => {
      fireEvent.scroll(scrollContainer)
    })
    expect(screen.getByTestId("settings-scroll-cue")).toBeTruthy()

    scrollContainer.scrollTop = 600
    await act(async () => {
      fireEvent.scroll(scrollContainer)
    })
    expect(screen.queryByTestId("settings-scroll-cue")).toBeNull()
  })

  it("renders restartNotice only when showRestartNotice is true", () => {
    const { rerender } = render(
      <I18nProvider initialLang="en">
        <PracticeSettingsDialog open onOpenChange={mock()} onApply={mock()} showRestartNotice={false}>
          <div>Settings body</div>
        </PracticeSettingsDialog>
      </I18nProvider>
    )
    expect(screen.queryByText(en["practice.restartNotice"])).toBeNull()

    rerender(
      <I18nProvider initialLang="en">
        <PracticeSettingsDialog open onOpenChange={mock()} onApply={mock()} showRestartNotice>
          <div>Settings body</div>
        </PracticeSettingsDialog>
      </I18nProvider>
    )
    expect(screen.getByText(en["practice.restartNotice"])).toBeTruthy()
  })
})
