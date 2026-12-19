import { describe, expect, it, mock } from "bun:test"
import { render, fireEvent } from "@testing-library/react"
import { useRef, useState } from "react"
import { ActionBar, GameCardContainer } from "../primitives"
import { SessionSummaryCard } from "../session-summary-card"
import { IncorrectCharsTable } from "../incorrect-chars-table"
import { I18nProvider } from "@/lib/i18n"

const t = (key: string) => key

function Harness({
  nextDisabled = false,
  suppressFocus = false,
  initialRoundKey,
}: {
  nextDisabled?: boolean
  suppressFocus?: boolean
  initialRoundKey?: number
}) {
  const [showResult, setShowResult] = useState(false)
  const [roundKey, setRoundKey] = useState(initialRoundKey)
  const inputRef = useRef<HTMLInputElement>(null)
  return (
    <div>
      <button type="button" data-testid="outside-nav">Header Nav</button>
      <GameCardContainer feedback={showResult ? "correct" : null}>
        <input ref={inputRef} data-testid="answer-input" type="text" />
        <ActionBar
          showResult={showResult}
          onSubmit={() => setShowResult(true)}
          onSkip={() => {
            if (roundKey !== undefined) {
              setRoundKey((k) => (k ?? 0) + 1)
            } else {
              setShowResult(true)
            }
          }}
          onNext={() => {
            setShowResult(false)
            if (roundKey !== undefined) setRoundKey((k) => (k ?? 0) + 1)
          }}
          nextDisabled={nextDisabled}
          suppressFocus={suppressFocus}
          returnFocusTarget={inputRef}
          roundKey={roundKey}
          submitLabel="Check"
          skipLabel="Skip"
          nextLabel="Next"
          t={t as never}
        />
      </GameCardContainer>
    </div>
  )
}

describe("ActionBar focus handoff", () => {
  it("moves focus to Next on submit/skip and returns focus to primary control on Next", async () => {
    const { getByRole, getByTestId } = render(<Harness />)
    const checkBtn = getByRole("button", { name: "Check" })
    checkBtn.focus()
    expect(document.activeElement).toBe(checkBtn)

    fireEvent.click(checkBtn)
    const nextBtn = getByRole("button", { name: "Next" })
    await new Promise((resolve) => requestAnimationFrame(resolve))
    expect(document.activeElement).toBe(nextBtn)

    fireEvent.click(nextBtn)
    await new Promise((resolve) => requestAnimationFrame(resolve))
    expect(document.activeElement).toBe(getByTestId("answer-input"))
  })

  it("does not steal focus when focus is outside the game card", async () => {
    const { getByRole, getByTestId } = render(<Harness />)
    const outsideNav = getByTestId("outside-nav")
    outsideNav.focus()
    expect(document.activeElement).toBe(outsideNav)

    // Trigger submit without moving focus into the card
    fireEvent.click(getByRole("button", { name: "Check" }))
    await new Promise((resolve) => requestAnimationFrame(resolve))
    expect(document.activeElement).toBe(outsideNav)
  })

  it("skips automatic focus when nextDisabled or suppressFocus is true", async () => {
    const { getByRole, getByTestId } = render(<Harness nextDisabled />)
    const input = getByTestId("answer-input")
    input.focus()
    fireEvent.click(getByRole("button", { name: "Check" }))
    await new Promise((resolve) => requestAnimationFrame(resolve))
    expect(document.activeElement).toBe(input)

    const suppressed = render(<Harness suppressFocus />)
    const suppressedInput = suppressed.getAllByTestId("answer-input")[1]!
    suppressedInput.focus()
    fireEvent.click(suppressed.getAllByRole("button", { name: "Check" })[0]!)
    await new Promise((resolve) => requestAnimationFrame(resolve))
    expect(document.activeElement).toBe(suppressedInput)
  })

  it("records the first ready roundKey without focusing and focuses returnFocusTarget on subsequent roundKey changes only when focus is inside the card or on body", async () => {
    const { getByRole, getByTestId, unmount } = render(<Harness initialRoundKey={1} />)
    await new Promise((resolve) => requestAnimationFrame(resolve))
    const input = getByTestId("answer-input")
    expect(document.activeElement).not.toBe(input)

    // Skip from inside the card increments roundKey while showResult stays false -> focuses input
    const skipBtn = getByRole("button", { name: "Skip" })
    skipBtn.focus()
    fireEvent.click(skipBtn)
    await new Promise((resolve) => requestAnimationFrame(resolve))
    expect(document.activeElement).toBe(input)

    // Triggering roundKey change while focus is outside the card does NOT steal focus
    const outsideNav = getByTestId("outside-nav")
    outsideNav.focus()
    fireEvent.click(skipBtn)
    await new Promise((resolve) => requestAnimationFrame(resolve))
    expect(document.activeElement).toBe(outsideNav)

    unmount()
  })
})

describe("SessionSummaryCard focus management", () => {
  it("focuses its h2 heading with tabIndex=-1 on mount", () => {
    const { getByRole } = render(
      <I18nProvider initialLang="en">
        <SessionSummaryCard
          title="Session complete"
          targetLabel="rounds"
          accuracyLabel="Accuracy"
          targetCount={5}
          accuracy={80}
          onRestart={mock()}
          onSwitchToInfinite={mock()}
          restartLabel="Restart session"
          switchLabel="Switch to infinite"
        />
      </I18nProvider>
    )
    const heading = getByRole("heading", { level: 2, name: "Session complete" })
    expect(heading.getAttribute("tabindex")).toBe("-1")
    expect(heading.className).toContain("inline-block")
    expect(heading.className).toContain("max-w-full")
    expect(document.activeElement).toBe(heading)
  })
})

describe("IncorrectCharsTable keyboard accessibility", () => {
  it("renders a keyboard-focusable region with accessible name and focus-visible outline", () => {
    const chars = new Map([
      ["あ", { count: 3, romaji: "a" }],
      ["い", { count: 2, romaji: "i" }],
    ])
    const { getByRole } = render(
      <IncorrectCharsTable
        incorrectChars={chars}
        tableCharacterLabel="Character"
        tableErrorsLabel="Errors"
        regionLabel="Most frequent errors"
        maxItems={10}
      />
    )
    const region = getByRole("region", { name: "Most frequent errors" })
    expect(region.getAttribute("tabindex")).toBe("0")
    expect(region.className).toContain("overflow-y-auto")
    expect(region.className).toContain("focus-visible:outline")
    region.focus()
    expect(document.activeElement).toBe(region)
  })
})
