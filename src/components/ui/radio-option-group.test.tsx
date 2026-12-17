import { describe, expect, it, mock } from "bun:test"
import * as React from "react"
import { fireEvent, render, screen } from "@testing-library/react"
import { RadioOptionGroup, type RadioOption } from "./radio-option-group"

type Choice = "a" | "b" | "c"

const options: RadioOption<Choice>[] = [
  { value: "a", content: "Alpha" },
  { value: "b", content: "Beta" },
  { value: "c", content: "Gamma" },
]

function ControlledGroup({
  initial = "a",
  items = options,
  onChange,
}: {
  initial?: Choice
  items?: RadioOption<Choice>[]
  onChange?: (value: Choice) => void
}) {
  const [value, setValue] = React.useState<Choice>(initial)
  return (
    <RadioOptionGroup
      value={value}
      onValueChange={(next) => {
        setValue(next)
        onChange?.(next)
      }}
      ariaLabel="Greek letters"
      options={items}
    />
  )
}

describe("RadioOptionGroup", () => {
  it("renders radiogroup and radio semantics with roving tabindex", () => {
    render(<ControlledGroup initial="b" />)
    const group = screen.getByRole("radiogroup", { name: "Greek letters" })
    expect(group).toBeTruthy()

    const alpha = screen.getByRole("radio", { name: "Alpha" })
    const beta = screen.getByRole("radio", { name: "Beta" })
    const gamma = screen.getByRole("radio", { name: "Gamma" })

    expect(alpha).toHaveAttribute("type", "button")
    expect(alpha).toHaveAttribute("aria-checked", "false")
    expect(alpha).toHaveAttribute("tabindex", "-1")

    expect(beta).toHaveAttribute("aria-checked", "true")
    expect(beta).toHaveAttribute("tabindex", "0")

    expect(gamma).toHaveAttribute("aria-checked", "false")
    expect(gamma).toHaveAttribute("tabindex", "-1")
  })

  it("supports arrow-key, Home, and End navigation with wrap-around and focus movement", () => {
    const onChange = mock()
    render(<ControlledGroup initial="a" onChange={onChange} />)

    const alpha = screen.getByRole("radio", { name: "Alpha" })
    const beta = screen.getByRole("radio", { name: "Beta" })
    const gamma = screen.getByRole("radio", { name: "Gamma" })

    alpha.focus()
    fireEvent.keyDown(alpha, { key: "ArrowRight" })
    expect(beta).toHaveAttribute("aria-checked", "true")
    expect(document.activeElement).toBe(beta)

    fireEvent.keyDown(beta, { key: "ArrowDown" })
    expect(gamma).toHaveAttribute("aria-checked", "true")
    expect(document.activeElement).toBe(gamma)

    // Wraps from last to first
    fireEvent.keyDown(gamma, { key: "ArrowRight" })
    expect(alpha).toHaveAttribute("aria-checked", "true")
    expect(document.activeElement).toBe(alpha)

    // Wraps from first to last
    fireEvent.keyDown(alpha, { key: "ArrowLeft" })
    expect(gamma).toHaveAttribute("aria-checked", "true")
    expect(document.activeElement).toBe(gamma)

    fireEvent.keyDown(gamma, { key: "ArrowUp" })
    expect(beta).toHaveAttribute("aria-checked", "true")
    expect(document.activeElement).toBe(beta)

    fireEvent.keyDown(beta, { key: "Home" })
    expect(alpha).toHaveAttribute("aria-checked", "true")
    expect(document.activeElement).toBe(alpha)

    fireEvent.keyDown(alpha, { key: "End" })
    expect(gamma).toHaveAttribute("aria-checked", "true")
    expect(document.activeElement).toBe(gamma)
    expect(onChange).toHaveBeenCalledTimes(7)
  })

  it("skips disabled options during keyboard navigation", () => {
    const items: RadioOption<Choice>[] = [
      { value: "a", content: "Alpha" },
      { value: "b", content: "Beta", disabled: true },
      { value: "c", content: "Gamma" },
    ]
    render(<ControlledGroup initial="a" items={items} />)

    const alpha = screen.getByRole("radio", { name: "Alpha" })
    const gamma = screen.getByRole("radio", { name: "Gamma" })

    alpha.focus()
    fireEvent.keyDown(alpha, { key: "ArrowRight" })
    expect(gamma).toHaveAttribute("aria-checked", "true")
    expect(document.activeElement).toBe(gamma)
  })

  it("renders shared sublabels with state-aware contrast classes and group hook", () => {
    const items: RadioOption<Choice>[] = [
      { value: "a", content: "Alpha", sublabel: "(1-10)" },
      { value: "b", content: "Beta", sublabel: "(11-20)" },
    ]
    render(<ControlledGroup initial="a" items={items} />)

    const alpha = screen.getByRole("radio", { name: "Alpha (1-10)" })
    const beta = screen.getByRole("radio", { name: "Beta (11-20)" })

    expect(alpha.className).toContain("group")
    expect(beta.className).toContain("group")

    const sublabel = alpha.querySelector(".radio-option-sublabel")
    expect(sublabel).toBeTruthy()
    expect(sublabel?.textContent).toBe("(1-10)")
    expect(sublabel?.className).toContain("text-muted-foreground")
    expect(sublabel?.className).toContain("group-aria-checked:text-inherit")
    expect(sublabel?.className).not.toContain("opacity-60")
  })
})
