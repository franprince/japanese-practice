import { afterEach, describe, expect, it } from "bun:test"
import { act, render, screen, waitFor } from "@testing-library/react"
import { toast } from "sonner"
import { ThemeProvider, useTheme, type Theme } from "@/lib/theme"
import { Toaster } from "./sonner"

function ThemeHarness() {
  const { setTheme } = useTheme()
  return (
    <>
      <button type="button" onClick={() => setTheme("notebook-dark")}>Set Dark</button>
      <button type="button" onClick={() => setTheme("mint")}>Set Mint</button>
      <button type="button" onClick={() => setTheme("ocean")}>Set Ocean</button>
      <Toaster />
    </>
  )
}

afterEach(() => {
  toast.dismiss()
  localStorage.clear()
  document.documentElement.removeAttribute("data-theme")
})

describe("Toaster theme sync", () => {
  const cases: Array<{ stored: Theme; expected: "light" | "dark" }> = [
    { stored: "notebook", expected: "light" },
    { stored: "daylight", expected: "light" },
    { stored: "lavender", expected: "light" },
    { stored: "mint", expected: "light" },
    { stored: "notebook-dark", expected: "dark" },
    { stored: "notebook-indigo", expected: "dark" },
    { stored: "midnight", expected: "dark" },
    { stored: "sakura", expected: "dark" },
    { stored: "ocean", expected: "dark" },
    { stored: "forest", expected: "dark" },
    { stored: "sunset", expected: "dark" },
  ]

  for (const { stored, expected } of cases) {
    it(`maps ${stored} to sonner theme "${expected}"`, async () => {
      localStorage.setItem("theme", stored)
      render(
        <ThemeProvider>
          <Toaster />
        </ThemeProvider>,
      )

      act(() => {
        toast("Theme check")
      })

      await waitFor(() => {
        const toaster = document.querySelector("[data-sonner-toaster]")
        expect(toaster).not.toBeNull()
        expect(toaster?.getAttribute("data-theme")).toBe(expected)
      })
    })
  }

  it("updates sonner theme when switching between light and dark app themes", async () => {
    render(
      <ThemeProvider>
        <ThemeHarness />
      </ThemeProvider>,
    )

    act(() => {
      toast("Theme check")
    })

    await waitFor(() => {
      expect(document.querySelector("[data-sonner-toaster]")?.getAttribute("data-theme")).toBe("light")
    })

    act(() => screen.getByRole("button", { name: "Set Dark" }).click())
    await waitFor(() => {
      expect(document.querySelector("[data-sonner-toaster]")?.getAttribute("data-theme")).toBe("dark")
    })

    act(() => screen.getByRole("button", { name: "Set Mint" }).click())
    await waitFor(() => {
      expect(document.querySelector("[data-sonner-toaster]")?.getAttribute("data-theme")).toBe("light")
    })

    act(() => screen.getByRole("button", { name: "Set Ocean" }).click())
    await waitFor(() => {
      expect(document.querySelector("[data-sonner-toaster]")?.getAttribute("data-theme")).toBe("dark")
    })
  })
})
