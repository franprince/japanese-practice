import { I18nProvider } from "@/lib/i18n"
import { describe, expect, it, mock } from "bun:test"
import { render, fireEvent } from "@testing-library/react"
import { LanguagePicker } from "./LanguagePicker"

const LANGUAGES = [
    { code: "FR", name: "French" },
    { code: "DE", name: "German" },
    { code: "ES", name: "Spanish" },
]

describe("LanguagePicker", () => {
    it("shows a visible Other... placeholder when unfocused and filters/selects by keyboard and pointer", () => {
        const onChoice = mock()
        const { getByRole } = render(
            <I18nProvider initialLang="en"><LanguagePicker
                languages={LANGUAGES}
                detected="ES"
                choice={{ mode: "auto" }}
                onChoice={onChoice}
            /></I18nProvider>
        )

        const input = getByRole("combobox", { name: "Other language" }) as HTMLInputElement
        expect(input.placeholder).toBe("Other...")

        // Keyboard filtering and selection
        fireEvent.focus(input)
        fireEvent.change(input, { target: { value: "fr" } })
        const option = getByRole("option")
        expect(option.textContent).toContain("French")
        fireEvent.keyDown(input, { key: "Enter" })
        expect(onChoice).toHaveBeenCalledWith({ mode: "custom", lang: "FR" })

        // Pointer selection
        onChoice.mockClear()
        fireEvent.focus(input)
        fireEvent.change(input, { target: { value: "ger" } })
        fireEvent.mouseDown(getByRole("option"))
        expect(onChoice).toHaveBeenCalledWith({ mode: "custom", lang: "DE" })
    })
})
