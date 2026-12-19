import { afterAll, afterEach, beforeEach, describe, expect, it } from "bun:test"
import { act, render, screen, waitFor } from "@testing-library/react"
import { renderToString } from "react-dom/server"
import { hydrateRoot, type Root } from "react-dom/client"
import en from "@/locales/en.json"
import ja from "@/locales/ja.json"
import { LanguageSwitcher } from "@/components/language-switcher"
import { I18nProvider, resetTranslationCacheForTests, seedTranslationCacheForTests, useI18n } from "../i18n"
import { ThemeProvider, useTheme } from "@/lib/theme"
import type { Language } from "../translations"

function Preferences() {
    const { lang, setLang, t, isLoading } = useI18n()
    const { theme, setTheme } = useTheme()
    return <div>
        <output data-testid="preference-value">{lang}:{theme}:{t("wordsLabel")}:{String(isLoading)}</output>
        <button onClick={() => setLang("es")}>Spanish</button>
        <button onClick={() => setLang("ja")}>Japanese</button>
        <button onClick={() => setLang("en")}>English</button>
        <button onClick={() => setTheme("ocean")}>Ocean</button>
    </div>
}
const ui = <ThemeProvider><I18nProvider><Preferences /></I18nProvider></ThemeProvider>
beforeEach(() => resetTranslationCacheForTests())
afterEach(() => localStorage.clear())
afterAll(() => seedTranslationCacheForTests("en", en))

describe("preference hydration", () => {
    for (const saved of [null, "en", "invalid"] as const) {
        it(`hydrates saved language ${saved} and theme without recoverable errors or default writes`, async () => {
            localStorage.clear()
            if (saved) localStorage.setItem("kana-words-lang", saved)
            localStorage.setItem("theme", "mint")
            const container = document.createElement("div")
            container.innerHTML = renderToString(ui)
            expect(container.textContent).toContain("es:notebook:Práctica de Rōmaji:false")
            document.body.appendChild(container)
            const errors: unknown[] = []
            let root!: Root
            try {
                await act(async () => { root = hydrateRoot(container, ui, { onRecoverableError: error => errors.push(error) }) })
                await waitFor(() => expect(container.textContent).toContain(`${saved === "en" ? "en" : "es"}:mint:${saved === "en" ? en.wordsLabel : "Práctica de Rōmaji"}:false`))
                expect(errors).toEqual([])
                expect(localStorage.getItem("kana-words-lang")).toBe(saved)
                expect(localStorage.getItem("theme")).toBe("mint")
            } finally {
                act(() => root?.unmount())
                container.remove()
            }
        })
    }
    it("rejects obsolete translation results and keeps default Spanish immediate", async () => {
        const pending = new Map<Language, (messages: Record<string, string>) => void>()
        const loader = (lang: Language) => new Promise<Record<string, string>>(resolve => pending.set(lang, resolve))
        render(<ThemeProvider><I18nProvider initialLang="es" translationLoader={loader}><Preferences /></I18nProvider></ThemeProvider>)
        act(() => screen.getByText("English").click())
        act(() => screen.getByText("Japanese").click())
        await act(async () => pending.get("ja")!({ wordsLabel: "Japanese words" }))
        await act(async () => pending.get("en")!({ wordsLabel: "English words" }))
        expect(screen.getByTestId("preference-value").textContent).toBe("ja:notebook:Japanese words:false")
        expect(document.documentElement.lang).toBe("ja")
        act(() => screen.getByText("English").click())
        act(() => screen.getByText("Spanish").click())
        await act(async () => pending.get("en")!({ wordsLabel: "Obsolete" }))
        expect(screen.getByTestId("preference-value").textContent).toBe("es:notebook:Práctica de Rōmaji:false")
        expect(document.documentElement.lang).toBe("es")
        expect(localStorage.getItem("kana-words-lang")).toBe("es")
    })
    it("renders default Spanish copy synchronously on SSR without an English flash", () => {
        const container = document.createElement("div")
        container.innerHTML = renderToString(<ThemeProvider><I18nProvider><Preferences /></I18nProvider></ThemeProvider>)
        expect(container.textContent).toContain("es:notebook:Práctica de Rōmaji:false")
    })
})

describe("translation failure ownership", () => {
    it("keeps the selected language on translation failure and ignores obsolete failures", async () => {
        const pending = new Map<Language, { resolve: (messages: Record<string, string>) => void; reject: (error: Error) => void }>()
        const loader = (lang: Language) => new Promise<Record<string, string>>((resolve, reject) => pending.set(lang, { resolve, reject }))
        render(<ThemeProvider><I18nProvider initialLang="es" translationLoader={loader}><Preferences /></I18nProvider></ThemeProvider>)
        act(() => screen.getByText("English").click())
        act(() => screen.getByText("Japanese").click())
        await act(async () => pending.get("ja")!.resolve({ wordsLabel: "Japanese words" }))
        await act(async () => pending.get("en")!.reject(new Error("obsolete load")))
        expect(screen.getByTestId("preference-value").textContent).toBe("ja:notebook:Japanese words:false")
        act(() => screen.getByText("English").click())
        await act(async () => pending.get("en")!.reject(new Error("load failed")))
        expect(screen.getByTestId("preference-value").textContent).toBe("en:notebook:Práctica de Rōmaji:false")
        expect(document.documentElement.lang).toBe("en")
        expect(localStorage.getItem("kana-words-lang")).toBe("en")
    })
})

describe("active catalog retention and switcher loading state", () => {
    it("retains English while Japanese loads and Japanese while English loads without flashing Spanish", async () => {
        const pending = new Map<Language, (messages: Record<string, string>) => void>()
        const loader = (lang: Language) => new Promise<Record<string, string>>(resolve => pending.set(lang, resolve))
        render(
            <ThemeProvider>
                <I18nProvider initialLang="es" translationLoader={loader}>
                    <Preferences />
                </I18nProvider>
            </ThemeProvider>
        )

        act(() => screen.getByText("English").click())
        await act(async () => pending.get("en")!(en))
        expect(screen.getByTestId("preference-value").textContent).toBe(`en:notebook:${en.wordsLabel}:false`)

        act(() => screen.getByText("Japanese").click())
        expect(screen.getByTestId("preference-value").textContent).toBe(`ja:notebook:${en.wordsLabel}:true`)
        expect(screen.getByTestId("preference-value").textContent).not.toContain("Práctica de Rōmaji")

        await act(async () => pending.get("ja")!(ja))
        expect(screen.getByTestId("preference-value").textContent).toBe(`ja:notebook:${ja.wordsLabel}:false`)

        act(() => screen.getByText("English").click())
        expect(screen.getByTestId("preference-value").textContent).toBe(`en:notebook:${ja.wordsLabel}:true`)
        expect(screen.getByTestId("preference-value").textContent).not.toContain("Práctica de Rōmaji")

        await act(async () => pending.get("en")!(en))
        expect(screen.getByTestId("preference-value").textContent).toBe(`en:notebook:${en.wordsLabel}:false`)
    })

    it("retains Spanish when switching ja -> es -> en so stale Japanese does not reappear", async () => {
        const pending = new Map<Language, (messages: Record<string, string>) => void>()
        const loader = (lang: Language) => new Promise<Record<string, string>>(resolve => pending.set(lang, resolve))
        render(
            <ThemeProvider>
                <I18nProvider initialLang="es" translationLoader={loader}>
                    <Preferences />
                </I18nProvider>
            </ThemeProvider>
        )

        act(() => screen.getByText("Japanese").click())
        await act(async () => pending.get("ja")!(ja))
        expect(screen.getByTestId("preference-value").textContent).toBe(`ja:notebook:${ja.wordsLabel}:false`)

        act(() => screen.getByText("Spanish").click())
        expect(screen.getByTestId("preference-value").textContent).toBe("es:notebook:Práctica de Rōmaji:false")

        act(() => screen.getByText("English").click())
        expect(screen.getByTestId("preference-value").textContent).toBe("en:notebook:Práctica de Rōmaji:true")
        expect(screen.getByTestId("preference-value").textContent).not.toContain(ja.wordsLabel)

        await act(async () => pending.get("en")!(en))
        expect(screen.getByTestId("preference-value").textContent).toBe(`en:notebook:${en.wordsLabel}:false`)
    })

    it("exposes aria-busy on LanguageSwitcher while loading without blocking switches", async () => {
        const pending = new Map<Language, (messages: Record<string, string>) => void>()
        const loader = (lang: Language) => new Promise<Record<string, string>>(resolve => pending.set(lang, resolve))
        render(
            <I18nProvider initialLang="es" translationLoader={loader}>
                <LanguageSwitcher />
            </I18nProvider>
        )

        const group = screen.getByRole("radiogroup")
        expect(group).not.toHaveAttribute("aria-busy")

        act(() => screen.getByRole("radio", { name: "EN (Inglés)" }).click())
        expect(group).toHaveAttribute("aria-busy", "true")
        await act(async () => pending.get("en")!(en))
        expect(group).not.toHaveAttribute("aria-busy")

        act(() => screen.getByRole("radio", { name: `JA (${en["languages.ja"]})` }).click())
        expect(group).toHaveAttribute("aria-busy", "true")
        expect(localStorage.getItem("kana-words-lang")).toBe("ja")

        await act(async () => pending.get("ja")!(ja))
        expect(group).not.toHaveAttribute("aria-busy")
    })
})
