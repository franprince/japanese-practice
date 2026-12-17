import { afterEach, describe, expect, it, mock } from "bun:test"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { I18nProvider } from "@/lib/i18n"
import { PracticeSettingsTrigger } from "./practice-settings-trigger"

afterEach(() => cleanup())

describe("PracticeSettingsTrigger", () => {
  it("asks to preload the settings dialog on hover, press, and focus before the click opens it", () => {
    const onClick = mock()
    const onPreload = mock()
    render(
      <I18nProvider initialLang="en">
        <PracticeSettingsTrigger onClick={onClick} onPreload={onPreload} />
      </I18nProvider>
    )
    const trigger = screen.getByTestId("settings-trigger")

    fireEvent.pointerEnter(trigger)
    fireEvent.focus(trigger)
    fireEvent.pointerDown(trigger)
    expect(onPreload).toHaveBeenCalledTimes(3)
    expect(onClick).not.toHaveBeenCalled()

    fireEvent.click(trigger)
    expect(onClick).toHaveBeenCalledTimes(1)
  })
})
