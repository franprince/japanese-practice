import { afterEach, beforeEach, describe, expect, it } from "bun:test"
import { act, waitFor } from "@testing-library/react"
import { renderToString } from "react-dom/server"
import { hydrateRoot, type Root } from "react-dom/client"
import { I18nProvider } from "@/lib/i18n"
import en from "@/locales/reader/en.json"
import * as dictionary from "../lib/dictionary"
import * as languages from "../lib/languages"
import * as tokenizer from "../lib/tokenizer"
import ReaderApp from "../reader-app"
import { vi } from "./vi"

function stubMatchMedia(matches: boolean) {
  const mm = ((query: string) => ({
    matches,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
  vi.stubGlobal("matchMedia", mm)
  window.matchMedia = mm
}

describe("ReaderApp SSR and hydration", () => {
  beforeEach(() => {
    const win = window as unknown as { happyDOM?: { setURL: (url: string) => void } }
    win.happyDOM?.setURL("http://localhost:3000/analyzer")
    localStorage.clear()
    stubMatchMedia(true)
    vi.spyOn(dictionary, "loadCore").mockReturnValue(new Promise(() => {}))
    vi.spyOn(dictionary, "loadRest").mockReturnValue(new Promise(() => {}))
    vi.spyOn(tokenizer, "warmUp").mockReturnValue(new Promise(() => {}))
    vi.spyOn(languages, "detectLanguages").mockResolvedValue({
      languages: [],
      detected: "EN-US",
      translationConfigured: false,
    })
  })

  afterEach(() => {
    const win = window as unknown as { happyDOM?: { setURL: (url: string) => void } }
    win.happyDOM?.setURL("http://localhost:3000/analyzer")
    localStorage.clear()
    tokenizer.resetTokenizerForTests()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it("renders real h1, kicker, mode selector, textarea, example chips, and attribution links during SSR", () => {
    const ui = (
      <I18nProvider initialLang="en">
        <ReaderApp title={en["reader.title"]} />
      </I18nProvider>
    )

    const html = renderToString(ui)
    const container = document.createElement("div")
    container.innerHTML = html

    expect(container.querySelector("h1")?.textContent).toBe(en["reader.title"])
    expect(container.textContent).toContain("ルビ · 読む")
    expect(container.querySelector('[role="radiogroup"]')).not.toBeNull()
    expect(container.querySelector("textarea")).not.toBeNull()
    expect(container.textContent).toContain("私は昨日、図書館で日本語の本を読んでいました。")
    expect(container.textContent).toContain("JMdict & KANJIDIC2")
    expect(container.querySelector('[aria-busy="true"]')).toBeNull()
  })

  it("hydrates cleanly with zero recoverable errors when query params and custom localStorage settings are present", async () => {
    localStorage.setItem("reader-ime", JSON.stringify(true))
    localStorage.setItem("reader-display", JSON.stringify({ furigana: false, romaji: true }))
    localStorage.setItem("reader-kanjiOpen", JSON.stringify(false))
    localStorage.setItem("reader-history", JSON.stringify(["猫を見る"]))
    localStorage.setItem("reader-translateTo", JSON.stringify({ mode: "en" }))

    const ui = (
      <I18nProvider initialLang="en">
        <ReaderApp title={en["reader.title"]} />
      </I18nProvider>
    )

    const ssrHtml = renderToString(ui)

    // Simulate opening /analyzer with query params on the client before hydration.
    window.history.replaceState(null, "", "/analyzer?q=%E6%97%A5%E6%9C%AC%E8%AA%9E&m=japanese")

    const container = document.createElement("div")
    container.innerHTML = ssrHtml
    document.body.appendChild(container)

    const errors: unknown[] = []
    let root!: Root
    try {
      await act(async () => {
        root = hydrateRoot(container, ui, {
          onRecoverableError: (error) => errors.push(error),
        })
      })

      await waitFor(() => {
        const textarea = container.querySelector("textarea") as HTMLTextAreaElement | null
        expect(textarea?.value).toBe("日本語")
      })

      const japaneseRadio = container.querySelectorAll('[role="radio"]')[1]
      expect(japaneseRadio?.getAttribute("aria-checked")).toBe("true")

      const imeButton = Array.from(container.querySelectorAll("button")).find((button) =>
        button.textContent?.includes(en["reader.ime.label"]),
      )
      expect(imeButton?.getAttribute("aria-pressed")).toBe("true")

      // Stored preferences must not be overwritten with SSR defaults during hydration.
      expect(JSON.parse(localStorage.getItem("reader-display")!)).toEqual({ furigana: false, romaji: true })
      expect(JSON.parse(localStorage.getItem("reader-kanjiOpen")!)).toBe(false)
      expect(JSON.parse(localStorage.getItem("reader-ime")!)).toBe(true)
      expect(JSON.parse(localStorage.getItem("reader-translateTo")!)).toEqual({ mode: "en" })
      expect(window.location.search).toContain("q=%E6%97%A5%E6%9C%AC%E8%AA%9E")
      expect(window.location.search).toContain("m=japanese")

      expect(errors).toEqual([])
    } finally {
      act(() => root?.unmount())
      container.remove()
    }
  })
})
