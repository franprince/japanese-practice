import { describe, expect, it } from "bun:test"
import { render, screen } from "@testing-library/react"
import { I18nProvider } from "@/lib/i18n"
import { SessionProgress } from "./session-progress"

describe("SessionProgress", () => {
  it("exposes exact correct, incorrect, and skipped counts in progressbar aria-label", () => {
    const { rerender } = render(
      <I18nProvider initialLang="en">
        <SessionProgress
          answeredCount={5}
          targetCount={10}
          playMode="session"
          sessionComplete={false}
          outcomes={["correct", "correct", "correct", "incorrect", "skipped"]}
        />
      </I18nProvider>,
    )

    const progress = screen.getByRole("progressbar", {
      name: "5 of 10 completed: 3 correct, 1 incorrect, 1 skipped",
    })
    expect(progress).toBeTruthy()

    rerender(
      <I18nProvider initialLang="en">
        <SessionProgress
          answeredCount={6}
          targetCount={10}
          playMode="session"
          sessionComplete={false}
          outcomes={["correct", "correct", "correct", "incorrect", "skipped", "incorrect"]}
        />
      </I18nProvider>,
    )

    expect(
      screen.getByRole("progressbar", {
        name: "6 of 10 completed: 3 correct, 2 incorrect, 1 skipped",
      }),
    ).toBeTruthy()
  })

  it("localizes progressbar outcome summary in Spanish", () => {
    render(
      <I18nProvider initialLang="es">
        <SessionProgress
          answeredCount={2}
          targetCount={5}
          playMode="session"
          sessionComplete={false}
          outcomes={["correct", "skipped"]}
        />
      </I18nProvider>,
    )

    expect(
      screen.getByRole("progressbar", {
        name: "2 de 5 completadas: 1 correctas, 0 incorrectas, 1 saltadas",
      }),
    ).toBeTruthy()
  })
})
