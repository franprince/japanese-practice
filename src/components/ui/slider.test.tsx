import * as React from "react"
import { describe, expect, it, mock } from "bun:test"
import { fireEvent, render, screen } from "@testing-library/react"
import { Slider } from "./slider"

describe("Slider", () => {
  it("forwards ref to the root element", () => {
    const ref = React.createRef<HTMLSpanElement>()
    render(<Slider ref={ref} defaultValue={[25]} />)

    expect(ref.current).not.toBeNull()
    expect(ref.current?.tagName).toBe("SPAN")
    expect(ref.current?.getAttribute("data-slot")).toBe("slider")
  })

  it("applies thumbLabels as aria-label attributes on thumbs", () => {
    render(
      <Slider
        min={1}
        max={10}
        value={[2, 8]}
        thumbLabels={["Minimum length", "Maximum length"]}
      />
    )

    const thumbs = screen.getAllByRole("slider")
    expect(thumbs).toHaveLength(2)
    expect(thumbs[0]?.getAttribute("aria-label")).toBe("Minimum length")
    expect(thumbs[1]?.getAttribute("aria-label")).toBe("Maximum length")
  })

  it("falls back to two thumb elements from min and max when value and defaultValue are omitted", () => {
    const { container } = render(<Slider min={0} max={50} />)

    expect(container.querySelectorAll('[data-slot="slider-thumb"]')).toHaveLength(2)
  })

  it("emits value changes on keyboard interaction", () => {
    const onValueChange = mock()
    render(
      <Slider
        min={1}
        max={10}
        step={1}
        value={[3, 6]}
        onValueChange={onValueChange}
      />
    )

    const [lowerThumb] = screen.getAllByRole("slider")
    fireEvent.keyDown(lowerThumb!, { key: "ArrowRight" })

    expect(onValueChange).toHaveBeenCalledWith([4, 6])
  })

  it("stops pointer down event propagation from root and thumbs", () => {
    const parentPointerDown = mock()
    const ref = React.createRef<HTMLSpanElement>()
    render(
      <div onPointerDown={parentPointerDown}>
        <Slider ref={ref} defaultValue={[50]} />
      </div>
    )

    const root = ref.current!
    const thumb = screen.getByRole("slider")
    root.setPointerCapture = mock()
    thumb.setPointerCapture = mock()

    fireEvent.pointerDown(root)
    fireEvent.pointerDown(thumb)

    expect(parentPointerDown).not.toHaveBeenCalled()
  })
})
