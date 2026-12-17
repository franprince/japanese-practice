import { afterEach, describe, expect, it } from "bun:test"
import { act, cleanup, render, screen } from "@testing-library/react"
import { I18nProvider } from "@/lib/i18n"
import { ThemeProvider } from "@/lib/theme"
import { practiceKey } from "@/lib/practice-preferences"
import en from "@/locales/en.json"
import { PracticePageShell } from "../practice-page-shell"

afterEach(() => {
  cleanup()
  localStorage.clear()
})

function renderShell() {
  return render(
    <ThemeProvider>
      <I18nProvider initialLang="en">
        <PracticePageShell<"dates", string>
          kind="dates"
          kicker="日付の練習"
          titleKey="datesTitle"
          subtitleKey="datesSubtitle"
          formatConfiguration={(settings, t) => t(settings.mode === "week_days" ? "weekDays" : settings.mode === "months" ? "monthsOnly" : "fullDates")}
          renderSubjectSettings={(draft, update) => (
            <button type="button" onClick={() => update({ mode: "months" })}>
              Select months ({draft.mode})
            </button>
          )}
          renderGameCard={(sessionProps, settings) => (
            <div data-testid="card">
              <span data-testid="session-id">{sessionProps.sessionId}</span>
              <span data-testid="card-mode">{settings.mode}</span>
              <span data-testid="disable-next">{String(sessionProps.disableNext)}</span>
              <button
                type="button"
                onClick={() => sessionProps.onSessionEvent({
                  type: "answer-submitted",
                  sessionId: sessionProps.sessionId,
                  questionId: 1,
                  correct: true,
                })}
              >
                Answer once
              </button>
            </div>
          )}
        />
      </I18nProvider>
    </ThemeProvider>,
  )
}

describe("PracticePageShell", () => {
  it("renders layout metadata, updates settings before resetting session, and switches to infinite from summary", () => {
    localStorage.setItem(practiceKey("dates"), JSON.stringify({
      version: 1,
      playMode: "session",
      targetCount: 1,
      mode: "week_days",
    }))

    renderShell()

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(en.datesTitle)
    expect(screen.getByTestId("card-mode").textContent).toBe("week_days")
    const initialSessionId = Number(screen.getByTestId("session-id").textContent)

    // Complete the 1-question session to reveal SessionSummaryCard
    act(() => screen.getByText("Answer once").click())
    expect(screen.getByTestId("disable-next").textContent).toBe("true")
    expect(screen.getByText(en.sessionSwitchToInfinite)).toBeTruthy()

    // Switch to infinite saves playMode: "infinite" and resets session
    act(() => screen.getByText(en.sessionSwitchToInfinite).click())
    const savedAfterSwitch = JSON.parse(localStorage.getItem(practiceKey("dates"))!)
    expect(savedAfterSwitch.playMode).toBe("infinite")
    expect(Number(screen.getByTestId("session-id").textContent)).toBe(initialSessionId + 1)
    expect(screen.getByTestId("disable-next").textContent).toBe("false")

    // Open settings dialog, change subject mode, and apply
    act(() => screen.getByRole("button", { name: en["practice.settings"] }).click())
    expect(screen.getByRole("heading", { name: en["practice.subject"] })).toBeTruthy()
    act(() => screen.getByText("Select months (week_days)").click())
    act(() => screen.getByRole("button", { name: en["settings.saveSettings"] }).click())

    const savedAfterApply = JSON.parse(localStorage.getItem(practiceKey("dates"))!)
    expect(savedAfterApply.mode).toBe("months")
    expect(screen.getByTestId("card-mode").textContent).toBe("months")
    expect(Number(screen.getByTestId("session-id").textContent)).toBe(initialSessionId + 2)
  })

  it("preserves progress on pacing-only edits and shows restartNotice only for active subject changes", () => {
    localStorage.setItem(practiceKey("dates"), JSON.stringify({
      version: 1,
      playMode: "session",
      targetCount: 10,
      mode: "week_days",
    }))

    render(
      <ThemeProvider>
        <I18nProvider initialLang="en">
          <PracticePageShell<"dates", string>
            kind="dates"
            kicker="日付の練習"
            titleKey="datesTitle"
            subtitleKey="datesSubtitle"
            formatConfiguration={(settings, t) => t(settings.mode === "week_days" ? "weekDays" : "monthsOnly")}
            renderSubjectSettings={(draft, update) => (
              <button type="button" onClick={() => update({ mode: "months" })}>
                Select months ({draft.mode})
              </button>
            )}
            renderGameCard={(sessionProps, settings) => (
              <div>
                <span data-testid="session-id">{sessionProps.sessionId}</span>
                <span data-testid="card-mode">{settings.mode}</span>
                <span data-testid="disable-next">{String(sessionProps.disableNext)}</span>
                <button
                  type="button"
                  onClick={() => {
                    sessionProps.onSessionEvent({
                      type: "answer-submitted",
                      sessionId: sessionProps.sessionId,
                      questionId: 1,
                      correct: true,
                    })
                    sessionProps.onSessionEvent({
                      type: "answer-submitted",
                      sessionId: sessionProps.sessionId,
                      questionId: 2,
                      correct: false,
                    })
                    sessionProps.onQuestionMissed?.("missed-1")
                  }}
                >
                  Answer two
                </button>
              </div>
            )}
          />
        </I18nProvider>
      </ThemeProvider>,
    )

    const initialSessionId = Number(screen.getByTestId("session-id").textContent)

    // At 0 answered questions, even a subject edit hides restartNotice
    act(() => screen.getByRole("button", { name: en["practice.settings"] }).click())
    act(() => screen.getByText("Select months (week_days)").click())
    expect(screen.queryByText(en["practice.restartNotice"])).toBeNull()
    act(() => screen.getByRole("button", { name: en["common.cancel"] }).click())

    // Answer 2 questions (1 correct, 1 missed)
    act(() => screen.getByText("Answer two").click())

    // Open settings mid-session: pacing-only edit hides restartNotice and preserves sessionId & progress
    act(() => screen.getByRole("button", { name: en["practice.settings"] }).click())
    act(() => screen.getByRole("button", { name: "20" }).click())
    expect(screen.queryByText(en["practice.restartNotice"])).toBeNull()
    act(() => screen.getByRole("button", { name: en["settings.saveSettings"] }).click())

    expect(Number(screen.getByTestId("session-id").textContent)).toBe(initialSessionId)
    expect(screen.getByTestId("disable-next").textContent).toBe("false")
    expect(JSON.parse(localStorage.getItem(practiceKey("dates"))!).targetCount).toBe(20)

    // Mid-session subject edit displays restartNotice and resets session on save
    act(() => screen.getByRole("button", { name: en["practice.settings"] }).click())
    act(() => screen.getByText("Select months (week_days)").click())
    expect(screen.getByText(en["practice.restartNotice"])).toBeTruthy()
    act(() => screen.getByRole("button", { name: en["settings.saveSettings"] }).click())

    expect(Number(screen.getByTestId("session-id").textContent)).toBe(initialSessionId + 1)
    expect(screen.getByTestId("card-mode").textContent).toBe("months")
  })
})
