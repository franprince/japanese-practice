import { describe, expect, it } from "bun:test"
import { render, screen } from "@testing-library/react"
import { I18nProvider } from "@/lib/i18n"
import { SkipLink } from "./skip-link"

describe("SkipLink", () => {
  it("renders a localized skip link targeting #main-content", () => {
    render(
      <I18nProvider initialLang="en">
        <SkipLink />
      </I18nProvider>,
    )

    const link = screen.getByRole("link", { name: "Skip to main content" })
    expect(link).toHaveAttribute("href", "#main-content")
    expect(link.className).toContain("sr-only")
    expect(link.className).toContain("focus:not-sr-only")
  })

  it("localizes the link label in Spanish", () => {
    render(
      <I18nProvider initialLang="es">
        <SkipLink />
      </I18nProvider>,
    )

    expect(screen.getByRole("link", { name: "Saltar al contenido principal" })).toHaveAttribute("href", "#main-content")
  })
})
