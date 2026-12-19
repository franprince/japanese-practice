import { describe, expect, it, spyOn } from "bun:test"
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime"
import { SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime"
import { StrictMode } from "react"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import WordsPage from "../../../app/words/page"
import { GameCard } from "./game-card"
import { WordsPracticeClient } from "./words-practice-client"
import { getWordsSubtitleKey } from "./words-subtitle"
import { I18nProvider } from "@/lib/i18n"
import { LiveAnnouncerProvider } from "@/components/ui/live-region"
import en from "@/locales/en.json"
import es from "@/locales/es.json"
import ja from "@/locales/ja.json"
import { ThemeProvider } from "@/lib/theme"
import { SiteHeader } from "@/components/layouts/site-header"
import { PracticeSettingsTrigger } from "@/components/game/practice-settings-trigger"
import { ReviewDeckBanner } from "@/components/game/review-deck-banner"
import { saveReviewItem } from "@/lib/review-deck"
import { practiceKey } from "@/lib/practice-preferences"
import * as shared from "@/lib/japanese/shared"
import * as words from "@/lib/japanese/words"
import type { CharacterGroup } from "@/types/japanese"
import { fixtureManifest } from "@/test/wordset-fixture"

const groups: CharacterGroup[] = [{ id: "vowels", label: "Vowels", labelJp: "あ", type: "hiragana", characters: ["あ"] }]
const router = { bfcacheId: "test", back() {}, forward() {}, refresh() {}, push() {}, replace() {}, prefetch() {} }
const ui = <StrictMode><AppRouterContext value={router}><SearchParamsContext value={new URLSearchParams()}><ThemeProvider><I18nProvider initialLang="en"><LiveAnnouncerProvider><WordsPage /></LiveAnnouncerProvider></I18nProvider></ThemeProvider></SearchParamsContext></AppRouterContext></StrictMode>
const clientOnlyUi = <StrictMode><AppRouterContext value={router}><SearchParamsContext value={new URLSearchParams()}><ThemeProvider><I18nProvider initialLang="en"><LiveAnnouncerProvider><WordsPracticeClient /></LiveAnnouncerProvider></I18nProvider></ThemeProvider></SearchParamsContext></AppRouterContext></StrictMode>

describe("Words filter initialization", () => {
    it("mounts GameCard immediately with server-provided character groups without calling getCharacterGroups", () => {
        const load = spyOn(shared, "getCharacterGroups")
        const getWord = spyOn(words, "getRandomWord").mockResolvedValue({ kana: "あいう", romaji: "aiu", type: "hiragana", groups: [] })
        const fetcher = spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(fixtureManifest({ version: 1 }))))
        try {
            const { container, unmount } = render(ui)
            expect(load).not.toHaveBeenCalled()
            expect(container.querySelector('[aria-busy="true"]')).toBeNull()
            unmount()
        } finally {
            load.mockRestore(); getWord.mockRestore(); fetcher.mockRestore()
        }
    })

    for (const applyBeforeLoad of [false, true]) {
        it(`loads current groups without overwriting an applied filter (${applyBeforeLoad})`, async () => {
            const pending: ((groups: CharacterGroup[]) => void)[] = []
            const load = spyOn(shared, "getCharacterGroups").mockImplementation(() => new Promise(resolve => pending.push(resolve)))
            const getWord = spyOn(words, "getRandomWord").mockResolvedValue({ kana: "あいう", romaji: "aiu", type: "hiragana", groups: [] })
            const fetcher = spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(fixtureManifest({ version: 1 }))))
            const originalScroll = HTMLElement.prototype.scrollIntoView
            HTMLElement.prototype.scrollIntoView = () => {}
            try {
                const { unmount } = render(clientOnlyUi)
                expect(pending).toHaveLength(2)
                if (applyBeforeLoad) {
                    fireEvent.click(screen.getByTestId("settings-trigger"))
                    fireEvent.click(await screen.findByRole("button", { name: "20" }))
                    fireEvent.click(screen.getByRole("button", { name: "Save Settings" }))
                }
                await act(async () => pending[1]!(groups))
                await act(async () => pending[0]!([{ ...groups[0]!, id: "obsolete", label: "Obsolete" }]))
                fireEvent.click(screen.getByTestId("settings-trigger"))
                fireEvent.click(await screen.findByRole("radio", { name: /Custom/ }))
                expect(screen.queryByText("Obsolete")).toBeNull()
                const save = screen.getByRole("button", { name: "Save Settings" })
                if (applyBeforeLoad) expect(save).toBeDisabled()
                else expect(save).toBeEnabled()
                unmount()
            } finally {
                load.mockRestore(); getWord.mockRestore(); fetcher.mockRestore()
                HTMLElement.prototype.scrollIntoView = originalScroll
            }
        })
    }
})

describe("Words load error recovery", () => {
    it("renders a retryable alert on rejected word load and recovers when Try again is clicked", async () => {
        const consoleError = spyOn(console, "error").mockImplementation(() => {})
        const load = spyOn(shared, "getCharacterGroups").mockResolvedValue(groups)
        let shouldFail = true
        const getWord = spyOn(words, "getRandomWord").mockImplementation(async () => {
            if (shouldFail) throw new Error("wordset load failed")
            return { kana: "あいう", romaji: "aiu", type: "hiragana", groups: [] }
        })
        const fetcher = spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(fixtureManifest({ version: 1 }))))
        let unmount: (() => void) | undefined
        try {
            const rendered = render(ui)
            unmount = rendered.unmount
            const retryButton = await screen.findByRole("button", { name: "Try again" })
            expect(screen.getByText("Could not load this practice. Try again.", { selector: "p" })).toBeTruthy()
            expect(screen.queryByText("No words available")).toBeNull()
            expect(retryButton.closest('[role="alert"]')).toBeNull()
            expect(retryButton.closest('[role="status"]')).toBeNull()
            await waitFor(() => {
                expect(
                    Array.from(rendered.container.querySelectorAll('[data-live-announcer] [role="alert"]')).map((el) => el.textContent),
                ).toContain("Could not load this practice. Try again.")
            })

            shouldFail = false
            fireEvent.click(retryButton)

            await waitFor(() => expect(screen.queryByRole("button", { name: "Try again" })).toBeNull())
            expect((await screen.findByTestId("question-display")).textContent).toBe("あいう")
        } finally {
            unmount?.()
            load.mockRestore(); getWord.mockRestore(); fetcher.mockRestore(); consoleError.mockRestore()
        }
    })

    it("renders a retryable alert instead of an infinite spinner when Guess distractors fail", async () => {
        const consoleError = spyOn(console, "error").mockImplementation(() => {})
        let charCalls = 0
        const getChar = spyOn(words, "getRandomCharacter").mockImplementation(async () => {
            charCalls += 1
            if (charCalls === 1) return { kana: "あ", romaji: "a", type: "hiragana", groups: [] }
            if (charCalls === 2) throw new Error("distractor failure")
            const fallback = [
                { kana: "い", romaji: "i", type: "hiragana" as const, groups: [] },
                { kana: "う", romaji: "u", type: "hiragana" as const, groups: [] },
                { kana: "え", romaji: "e", type: "hiragana" as const, groups: [] },
            ]
            return fallback[(charCalls - 3) % fallback.length]!
        })
        let unmount: (() => void) | undefined
        try {
            const rendered = render(
                <ThemeProvider>
                    <I18nProvider initialLang="en">
                        <LiveAnnouncerProvider>
                            <GameCard
                                mode="hiragana"
                                filter={{ selectedGroups: ["vowels"], minLength: 1, maxLength: 6 }}
                                gameType="guess"
                                sessionId={0}
                                onSessionEvent={() => {}}
                                suppressFocus
                            />
                        </LiveAnnouncerProvider>
                    </I18nProvider>
                </ThemeProvider>,
            )
            unmount = rendered.unmount
            const retryButton = await screen.findByRole("button", { name: "Try again" })
            expect(screen.getByText("Could not load this practice. Try again.", { selector: "p" })).toBeTruthy()
            expect(retryButton.closest('[role="alert"]')).toBeNull()
            expect(rendered.container.querySelector(".animate-spin")).toBeNull()
            await waitFor(() => {
                expect(
                    Array.from(rendered.container.querySelectorAll('[data-live-announcer] [role="alert"]')).map((el) => el.textContent),
                ).toContain("Could not load this practice. Try again.")
            })

            fireEvent.click(retryButton)

            await waitFor(() => expect(screen.queryByRole("button", { name: "Try again" })).toBeNull())
            expect(await screen.findByText("い")).toBeTruthy()
            expect(screen.getAllByTestId("guess-option")).toHaveLength(3)
        } finally {
            unmount?.()
            getChar.mockRestore(); consoleError.mockRestore()
        }
    })

    it("announces WordsPracticeClient group loading politely and group errors assertively without wrapping Retry in role=alert", async () => {
        let rejectGroups: ((err: Error) => void) | undefined
        let calls = 0
        const load = spyOn(shared, "getCharacterGroups").mockImplementation(() => {
            calls += 1
            if (calls <= 2) {
                return new Promise((_, reject) => {
                    rejectGroups = reject
                })
            }
            return Promise.resolve(groups)
        })
        const getWord = spyOn(words, "getRandomWord").mockResolvedValue({ kana: "あいう", romaji: "aiu", type: "hiragana", groups: [] })
        const fetcher = spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(fixtureManifest({ version: 1 }))))
        let unmount: (() => void) | undefined
        try {
            const rendered = render(clientOnlyUi)
            unmount = rendered.unmount
            const inlineLive = () =>
                Array.from(rendered.container.querySelectorAll('[role="status"], [role="alert"]')).filter(
                    (el) => !el.closest("[data-live-announcer]"),
                )
            expect(inlineLive()).toHaveLength(0)
            expect(
                Array.from(rendered.container.querySelectorAll('[data-live-announcer] [role="status"]')).map((el) => el.textContent),
            ).toContain("Loading...")

            await act(async () => {
                rejectGroups?.(new Error("groups failed"))
            })

            const retryButton = await screen.findByRole("button", { name: "Try again" })
            expect(retryButton.closest('[role="alert"]')).toBeNull()
            expect(inlineLive()).toHaveLength(0)
            expect(
                Array.from(rendered.container.querySelectorAll('[data-live-announcer] [role="alert"]')).map((el) => el.textContent),
            ).toContain("Could not load this practice. Try again.")

            fireEvent.click(retryButton)
            expect((await screen.findByTestId("question-display")).textContent).toBe("あいう")
        } finally {
            unmount?.()
            load.mockRestore(); getWord.mockRestore(); fetcher.mockRestore()
        }
    })

    it("keeps the Settings-only empty state for genuine empty-filter null results", async () => {
        const getWord = spyOn(words, "getRandomWord").mockResolvedValue(null)
        let unmount: (() => void) | undefined
        try {
            ;({ unmount } = render(
                <ThemeProvider>
                    <I18nProvider initialLang="en">
                        <GameCard
                            mode="hiragana"
                            filter={{ selectedGroups: ["vowels"], minLength: 1, maxLength: 6 }}
                            gameType="words"
                            sessionId={0}
                            onSessionEvent={() => {}}
                            suppressFocus
                        />
                    </I18nProvider>
                </ThemeProvider>,
            ))
            expect(await screen.findByRole("button", { name: "Settings" })).toBeTruthy()
            expect(screen.queryByRole("alert")).toBeNull()
            expect(screen.queryByRole("button", { name: "Try again" })).toBeNull()
        } finally {
            unmount?.()
            getWord.mockRestore()
        }
    })
})

describe("Words pacing updates", () => {
    it("preserves progress on pacing-only edits and resets on subject changes", async () => {
        localStorage.clear()
        const load = spyOn(shared, "getCharacterGroups").mockResolvedValue(groups)
        const getWord = spyOn(words, "getRandomWord").mockResolvedValue({ kana: "あ", romaji: "a", type: "hiragana", groups: [] })
        const fetcher = spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(fixtureManifest({ version: 1 }))))
        let unmount: (() => void) | undefined
        try {
            ;({ unmount } = render(ui))
            expect((await screen.findByTestId("question-display")).textContent).toBe("あ")

            // Submit a correct answer so session is active
            const input = screen.getByRole("textbox")
            fireEvent.change(input, { target: { value: "a" } })
            fireEvent.keyDown(input, { key: "Enter" })
            await waitFor(() => {
                const bar = screen.getByRole("progressbar")
                expect(bar.getAttribute("value")).toBe("1")
                expect(bar.getAttribute("max")).toBe("10")
            })

            // Open settings and change only targetCount to 20 -> no restart notice, progress preserved
            fireEvent.click(screen.getByTestId("settings-trigger"))
            fireEvent.click(await screen.findByRole("button", { name: "20" }))
            expect(screen.queryByText(en["practice.restartNotice"])).toBeNull()
            fireEvent.click(screen.getByRole("button", { name: "Save Settings" }))

            await waitFor(() => {
                const bar = screen.getByRole("progressbar")
                expect(bar.getAttribute("value")).toBe("1")
                expect(bar.getAttribute("max")).toBe("20")
            })

            // Open settings and change subject mode to Katakana -> restart notice shown, session resets on save
            fireEvent.click(screen.getByTestId("settings-trigger"))
            fireEvent.click(await screen.findByRole("radio", { name: /katakana/i }))
            expect(screen.getByText(en["practice.restartNotice"])).toBeTruthy()
            fireEvent.click(screen.getByRole("button", { name: "Save Settings" }))

            await waitFor(() => {
                const bar = screen.getByRole("progressbar")
                expect(bar.getAttribute("value")).toBe("0")
                expect(bar.getAttribute("max")).toBe("20")
            })
        } finally {
            unmount?.()
            localStorage.clear()
            load.mockRestore(); getWord.mockRestore(); fetcher.mockRestore()
        }
    })
})

describe("Words mode-aware subtitle", () => {
    it("resolves mode-aware subtitle keys for guess, typed, and custom modes", () => {
        expect(getWordsSubtitleKey("hiragana", "guess")).toBe("tipGuess")
        expect(getWordsSubtitleKey("katakana", "guess")).toBe("tipGuess")
        expect(getWordsSubtitleKey("both", "guess")).toBe("tipGuess")
        expect(getWordsSubtitleKey("custom", "guess")).toBe("tipGuess")
        expect(getWordsSubtitleKey("hiragana", "words")).toBe("tipTyping")
        expect(getWordsSubtitleKey("katakana", "words")).toBe("tipTyping")
        expect(getWordsSubtitleKey("both", "characters")).toBe("tipTyping")
        expect(getWordsSubtitleKey("custom", "words")).toBe("tip")
        expect(getWordsSubtitleKey("custom", "characters")).toBe("tip")
    })

    it("renders the multiple-choice subtitle for /words?preset=beginner without mentioning typing or filters", async () => {
        localStorage.clear()
        const load = spyOn(shared, "getCharacterGroups").mockResolvedValue(groups)
        const getChar = spyOn(words, "getRandomCharacter").mockResolvedValue({ kana: "あ", romaji: "a", type: "hiragana", groups: [] })
        const fetcher = spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(fixtureManifest({ version: 1 }))))
        let unmount: (() => void) | undefined
        try {
            ;({ unmount } = render(
                <AppRouterContext.Provider value={router}>
                    <SearchParamsContext.Provider value={new URLSearchParams("preset=beginner")}>
                        <ThemeProvider>
                            <I18nProvider initialLang="en">
                                <WordsPage />
                            </I18nProvider>
                        </ThemeProvider>
                    </SearchParamsContext.Provider>
                </AppRouterContext.Provider>,
            ))
            const subtitle = await screen.findByText(en.tipGuess)
            expect(subtitle).toBeTruthy()
            expect(subtitle.textContent).not.toMatch(/type|filter/i)
        } finally {
            unmount?.()
            load.mockRestore(); getChar.mockRestore(); fetcher.mockRestore()
            localStorage.clear()
        }
    })

    for (const [lang, locale] of [["en", en], ["es", es], ["ja", ja]] as const) {
        it(`updates the subtitle across hiragana, katakana, both, and custom modes in ${lang}`, async () => {
            localStorage.clear()
            const load = spyOn(shared, "getCharacterGroups").mockResolvedValue(groups)
            const getWord = spyOn(words, "getRandomWord").mockResolvedValue({ kana: "あいう", romaji: "aiu", type: "hiragana", groups: [] })
            const fetcher = spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(fixtureManifest({ version: 1 }))))
            const originalScroll = HTMLElement.prototype.scrollIntoView
            HTMLElement.prototype.scrollIntoView = () => {}
            let unmount: (() => void) | undefined
            try {
                ;({ unmount } = render(
                    <AppRouterContext.Provider value={router}>
                        <SearchParamsContext.Provider value={new URLSearchParams()}>
                            <ThemeProvider>
                                <I18nProvider initialLang={lang}>
                                    <WordsPage />
                                </I18nProvider>
                            </ThemeProvider>
                        </SearchParamsContext.Provider>
                    </AppRouterContext.Provider>,
                ))
                // Default mode is hiragana + words -> tipTyping
                expect(await screen.findByText(locale.tipTyping)).toBeTruthy()

                // Switch to katakana -> still tipTyping
                fireEvent.click(screen.getByTestId("settings-trigger"))
                fireEvent.click(await screen.findByRole("radio", { name: new RegExp(locale.katakanaLabel) }))
                fireEvent.click(screen.getByRole("button", { name: locale["settings.saveSettings"] }))
                expect(await screen.findByText(locale.tipTyping)).toBeTruthy()

                // Switch to both -> still tipTyping
                fireEvent.click(screen.getByTestId("settings-trigger"))
                fireEvent.click(await screen.findByRole("radio", { name: new RegExp(locale.bothLabel) }))
                fireEvent.click(screen.getByRole("button", { name: locale["settings.saveSettings"] }))
                expect(await screen.findByText(locale.tipTyping)).toBeTruthy()

                // Switch to custom -> tip (typing + filter)
                fireEvent.click(screen.getByTestId("settings-trigger"))
                fireEvent.click(await screen.findByRole("radio", { name: new RegExp(locale.custom) }))
                fireEvent.click(screen.getByRole("button", { name: locale["settings.saveSettings"] }))
                expect(await screen.findByText(locale.tip)).toBeTruthy()
            } finally {
                unmount?.()
                load.mockRestore(); getWord.mockRestore(); fetcher.mockRestore()
                HTMLElement.prototype.scrollIntoView = originalScroll
                localStorage.clear()
            }
        })
    }
})

describe("Words chrome memoization", () => {
    it("avoids steady-state chrome re-renders on answers and skips", async () => {
        localStorage.clear()
        localStorage.setItem(practiceKey("words"), JSON.stringify({
            version: 1,
            mode: "hiragana",
            gameType: "characters",
            playMode: "session",
            targetCount: 10,
            filter: null,
        }))
        const sampleWord = { kana: "あ", romaji: "a", type: "hiragana" as const, groups: [] }
        saveReviewItem("words", { word: sampleWord, options: null }, "missed")
        const load = spyOn(shared, "getCharacterGroups").mockResolvedValue(groups)
        const getChar = spyOn(words, "getRandomCharacter").mockResolvedValue(sampleWord)
        const fetcher = spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(fixtureManifest({ version: 1 }))))
        const siteHeaderSpy = spyOn(SiteHeader as unknown as { type: (...args: any[]) => any }, "type")
        const bannerSpy = spyOn(ReviewDeckBanner as unknown as { type: (...args: any[]) => any }, "type")
        const triggerSpy = spyOn(PracticeSettingsTrigger as unknown as { type: (...args: any[]) => any }, "type")
        let unmount: (() => void) | undefined
        try {
            ;({ unmount } = render(
                <AppRouterContext.Provider value={router}>
                    <SearchParamsContext.Provider value={new URLSearchParams()}>
                        <ThemeProvider>
                            <I18nProvider initialLang="en">
                                <WordsPracticeClient initialCharacterGroups={groups} />
                            </I18nProvider>
                        </ThemeProvider>
                    </SearchParamsContext.Provider>
                </AppRouterContext.Provider>,
            ))
            expect((await screen.findByTestId("question-display")).textContent).toBe("あ")

            // Turn 1 transitions inProgress from false -> true
            const input = screen.getByRole("textbox")
            fireEvent.change(input, { target: { value: "a" } })
            fireEvent.keyDown(input, { key: "Enter" })
            await waitFor(() => expect(screen.getByRole("progressbar").getAttribute("value")).toBe("1"))
            fireEvent.click(screen.getByRole("button", { name: en.nextWord }))
            await waitFor(() => expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe(""))

            siteHeaderSpy.mockClear()
            bannerSpy.mockClear()
            triggerSpy.mockClear()

            // Turn 2: steady-state correct answer
            fireEvent.change(screen.getByRole("textbox"), { target: { value: "a" } })
            fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" })
            await waitFor(() => expect(screen.getByRole("progressbar").getAttribute("value")).toBe("2"))
            fireEvent.click(screen.getByRole("button", { name: en.nextWord }))
            await waitFor(() => expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe(""))

            // Turn 3: steady-state skip
            fireEvent.click(screen.getByRole("button", { name: en.skip }))
            await waitFor(() => expect(screen.getByRole("progressbar").getAttribute("value")).toBe("3"))

            expect(siteHeaderSpy).toHaveBeenCalledTimes(0)
            expect(bannerSpy).toHaveBeenCalledTimes(0)
            expect(triggerSpy).toHaveBeenCalledTimes(0)
        } finally {
            unmount?.()
            siteHeaderSpy.mockRestore()
            bannerSpy.mockRestore()
            triggerSpy.mockRestore()
            load.mockRestore(); getChar.mockRestore(); fetcher.mockRestore()
            localStorage.clear()
        }
    })
})
