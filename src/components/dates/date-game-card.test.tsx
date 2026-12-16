import { describe, expect, it } from "bun:test"
import { render, fireEvent } from "@testing-library/react"
import { I18nProvider } from "@/lib/i18n"
import { DateGameCard } from "./date-game-card"

describe("DateGameCard prompt format toggle", () => {
    for (const mode of ["months", "week_days"] as const) {
        it(`renders visible localized text and matching aria-label in ${mode} mode`, () => {
            const { getByRole } = render(
                <I18nProvider initialLang="en">
                    <DateGameCard mode={mode} sessionId={1} onSessionEvent={() => {}} />
                </I18nProvider>
            )
            const toggle = getByRole("button", { name: "Show Number" })
            expect(toggle.textContent).toContain("Show Number")
            expect(toggle.getAttribute("aria-label")).toBe("Show Number")
            expect(toggle.getAttribute("aria-pressed")).toBe("false")

            fireEvent.click(toggle)
            expect(toggle.textContent).toContain("Show Name")
            expect(toggle.getAttribute("aria-label")).toBe("Show Name")
            expect(toggle.getAttribute("aria-pressed")).toBe("true")
        })
    }
})
