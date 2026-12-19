import { afterEach, beforeEach, describe, expect, it } from "bun:test"
import { act, fireEvent, waitFor } from "@testing-library/react"
import type { IpadicFeatures } from "kuromoji"
import { Profiler } from "react"
import { renderToString } from "react-dom/server"
import { hydrateRoot, type Root } from "react-dom/client"
import { I18nProvider } from "@/lib/i18n"
import en from "@/locales/reader/en.json"
import * as dictionary from "../lib/dictionary"
import * as languages from "../lib/languages"
import { READER_STORAGE_KEYS } from "../lib/storage"
import * as tokenizer from "../lib/tokenizer"
import * as translate from "../lib/translate"
import ReaderApp from "../reader-app"
import { vi } from "./vi"

function spyOnLocalStorageSetItem() {
  const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage")
  const backing = globalThis.localStorage
  const calls: Array<[string, string]> = []
  const proxy = new Proxy(backing, {
    get(target, prop, receiver) {
      if (prop === "setItem") {
        return (key: string, value: string) => {
          calls.push([String(key), String(value)])
          return target.setItem(key, value)
        }
      }
      const value = Reflect.get(target, prop, receiver)
      return typeof value === "function" ? value.bind(target) : value
    },
  })
  Object.defineProperty(globalThis, "localStorage", {
    value: proxy,
    writable: true,
    enumerable: true,
    configurable: true,
  })
  return {
    calls,
    restore() {
      if (originalDescriptor) {
        Object.defineProperty(globalThis, "localStorage", originalDescriptor)
      }
    },
  }
}

function makeToken(surface: string, pos: string, reading: string, basic = surface, detail = "一般"): IpadicFeatures {
  return {
    word_id: 1,
    word_type: "KNOWN",
    word_position: 1,
    surface_form: surface,
    pos,
    pos_detail_1: detail,
    pos_detail_2: "*",
    pos_detail_3: "*",
    conjugated_type: "*",
    conjugated_form: "*",
    basic_form: basic,
    reading,
    pronunciation: reading,
  }
}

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
    sessionStorage.clear()
    languages.resetLanguageCacheForTests()
    translate.resetTranslateCacheForTests()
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
    sessionStorage.clear()
    languages.resetLanguageCacheForTests()
    translate.resetTranslateCacheForTests()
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

  it("performs 0 mount localStorage.setItem writes, 0 redundant detectLanguages calls, and <= 2 Profiler commits on warm SSR hydration", async () => {
    localStorage.setItem(READER_STORAGE_KEYS.ime, JSON.stringify(true))
    localStorage.setItem(READER_STORAGE_KEYS.display, JSON.stringify({ furigana: false, romaji: true }))
    localStorage.setItem(READER_STORAGE_KEYS.kanjiOpen, JSON.stringify(false))
    localStorage.setItem(READER_STORAGE_KEYS.history, JSON.stringify(["猫を見る"]))
    localStorage.setItem(READER_STORAGE_KEYS.translateTo, JSON.stringify({ mode: "auto" }))
    sessionStorage.setItem(
      "reader-cache-languages",
      JSON.stringify({ configured: true, languages: languages.FALLBACK_LANGUAGES }),
    )
    sessionStorage.setItem("reader-cache-locale", JSON.stringify({ country: "US" }))

    const detectSpy = vi.spyOn(languages, "detectLanguages")
    detectSpy.mockClear()

    let commits = 0
    const ui = (
      <Profiler id="reader-warm" onRender={() => { commits += 1 }}>
        <I18nProvider initialLang="en">
          <ReaderApp title={en["reader.title"]} />
        </I18nProvider>
      </Profiler>
    )

    const ssrHtml = renderToString(ui)
    commits = 0

    const container = document.createElement("div")
    container.innerHTML = ssrHtml
    document.body.appendChild(container)

    const storageSpy = spyOnLocalStorageSetItem()
    const errors: unknown[] = []
    let root!: Root
    try {
      await act(async () => {
        root = hydrateRoot(container, ui, {
          onRecoverableError: (error) => errors.push(error),
        })
      })

      const imeButton = Array.from(container.querySelectorAll("button")).find((button) =>
        button.textContent?.includes(en["reader.ime.label"]),
      )
      expect(imeButton?.getAttribute("aria-pressed")).toBe("true")
      expect(errors).toEqual([])
      expect(storageSpy.calls).toEqual([])
      expect(detectSpy).toHaveBeenCalledTimes(0)
      expect(commits).toBeLessThanOrEqual(2)
    } finally {
      storageSpy.restore()
      act(() => root?.unmount())
      container.remove()
    }
  })

  it("performs 0 mount localStorage.setItem writes on cold SSR hydration and fetches languages and locale once", async () => {
    vi.restoreAllMocks()
    vi.spyOn(dictionary, "loadCore").mockReturnValue(new Promise(() => {}))
    vi.spyOn(dictionary, "loadRest").mockReturnValue(new Promise(() => {}))
    vi.spyOn(tokenizer, "warmUp").mockReturnValue(new Promise(() => {}))

    const fetchedUrls: string[] = []
    vi.stubGlobal(
      "fetch",
      (async (input: RequestInfo | URL) => {
        const url = String(input)
        fetchedUrls.push(url)
        if (url.includes("/api/reader/locale")) return Response.json({ country: "US" })
        if (url.includes("/api/reader/languages")) {
          return Response.json({ configured: true, languages: languages.FALLBACK_LANGUAGES })
        }
        return new Response("not found", { status: 404 })
      }) as unknown as typeof fetch,
    )

    const ui = (
      <I18nProvider initialLang="en">
        <ReaderApp title={en["reader.title"]} />
      </I18nProvider>
    )
    const ssrHtml = renderToString(ui)

    const container = document.createElement("div")
    container.innerHTML = ssrHtml
    document.body.appendChild(container)

    const storageSpy = spyOnLocalStorageSetItem()
    const errors: unknown[] = []
    let root!: Root
    try {
      await act(async () => {
        root = hydrateRoot(container, ui, {
          onRecoverableError: (error) => errors.push(error),
        })
      })

      await waitFor(() => {
        expect(fetchedUrls.filter((u) => u.includes("/api/reader/languages"))).toHaveLength(1)
        expect(fetchedUrls.filter((u) => u.includes("/api/reader/locale"))).toHaveLength(1)
      })

      expect(errors).toEqual([])
      expect(storageSpy.calls).toEqual([])
    } finally {
      storageSpy.restore()
      act(() => root?.unmount())
      container.remove()
    }
  })

  it("persists display options, kanji panel visibility, IME toggle, and translation language on user change and fetches locale when switching back to auto", async () => {
    vi.restoreAllMocks()
    vi.spyOn(dictionary, "loadCore").mockResolvedValue({ words: "test", kanji: "test", restCount: 0 } as never)
    vi.spyOn(dictionary, "loadRest").mockResolvedValue(0 as never)
    vi.spyOn(dictionary, "getKanji").mockImplementation((char) =>
      char === "本" ? { char: "本", meanings: ["book"], onyomi: ["ホン"], kunyomi: ["もと"], strokeCount: 5, grade: 1, jlpt: "N5" } : undefined,
    )
    vi.spyOn(dictionary, "wordsWithKanji").mockReturnValue([])
    vi.spyOn(tokenizer, "warmUp").mockResolvedValue(undefined)
    vi.spyOn(tokenizer, "tokenize").mockResolvedValue([
      makeToken("本", "名詞", "ホン"),
      makeToken("を", "助詞", "ヲ", "を", "格助詞"),
      makeToken("読む", "動詞", "ヨム", "読む", "自立"),
      makeToken("\n", "記号", "\n", "\n", "空白"),
      makeToken("猫", "名詞", "ネコ"),
      makeToken("を", "助詞", "ヲ", "を", "格助詞"),
      makeToken("見る", "動詞", "ミル", "見る", "自立"),
    ])

    // Seed saved 'en' language choice + cached languages ONLY (no locale cached yet).
    localStorage.setItem(READER_STORAGE_KEYS.translateTo, JSON.stringify({ mode: "en" }))
    sessionStorage.setItem(
      "reader-cache-languages",
      JSON.stringify({ configured: true, languages: languages.FALLBACK_LANGUAGES }),
    )
    const fetchedUrls: string[] = []
    vi.stubGlobal(
      "fetch",
      (async (input: RequestInfo | URL) => {
        const url = String(input)
        fetchedUrls.push(url)
        if (url.includes("/api/reader/locale")) return Response.json({ country: "ES" })
        if (url.includes("/api/reader/languages")) {
          return Response.json({ configured: true, languages: languages.FALLBACK_LANGUAGES })
        }
        return Response.json({ text: "Read a book\nSee a cat", provider: "DeepL", lines: ["Read a book", "See a cat"] })
      }) as unknown as typeof fetch,
    )

    const ui = (
      <I18nProvider initialLang="es">
        <ReaderApp title={en["reader.title"]} />
      </I18nProvider>
    )
    const ssrHtml = renderToString(ui)
    window.history.replaceState(null, "", `/analyzer?q=${encodeURIComponent("本を読む\n猫を見る")}`)

    const container = document.createElement("div")
    container.innerHTML = ssrHtml
    document.body.appendChild(container)

    const storageSpy = spyOnLocalStorageSetItem()
    let root!: Root
    try {
      await act(async () => {
        root = hydrateRoot(container, ui)
      })

      // Wait for debounced lyrics analysis to render LyricsView + Kanji panel.
      await waitFor(() => {
        expect(container.querySelector('[role="list"]')).not.toBeNull()
        expect(container.querySelector("aside")).not.toBeNull()
      })

      // Mount + analysis did not write any preference keys and did not fetch locale while choice.mode === 'en'.
      expect(storageSpy.calls).toEqual([])
      expect(fetchedUrls.some((u) => u.includes("/api/reader/locale"))).toBe(false)

      // 1. Toggle IME -> writes reader-ime immediately.
      const imeButton = Array.from(container.querySelectorAll("button")).find((b) =>
        b.querySelector("span")?.textContent === "あ",
      )
      expect(imeButton).toBeDefined()
      await act(async () => {
        fireEvent.click(imeButton!)
      })
      expect(JSON.parse(localStorage.getItem(READER_STORAGE_KEYS.ime)!)).toBe(true)

      // 2. Toggle furigana display option -> writes reader-display immediately.
      const furiganaButton = Array.from(container.querySelectorAll("button")).find((b) =>
        b.textContent?.includes("ふりがな"),
      )
      expect(furiganaButton).toBeDefined()
      await act(async () => {
        fireEvent.click(furiganaButton!)
      })
      expect(JSON.parse(localStorage.getItem(READER_STORAGE_KEYS.display)!)).toEqual({
        furigana: false,
        romaji: true,
      })

      // 3. Hide kanji panel -> writes reader-kanjiOpen immediately.
      const hideKanjiButton = container.querySelector("aside button") as HTMLButtonElement | null
      expect(hideKanjiButton).not.toBeNull()
      await act(async () => {
        fireEvent.click(hideKanjiButton!)
      })
      expect(JSON.parse(localStorage.getItem(READER_STORAGE_KEYS.kanjiOpen)!)).toBe(false)

      // 4. Switch translation language from 'en' back to 'auto' -> writes reader-translateTo AND fetches /api/reader/locale.
      const autoLangButton = Array.from(container.querySelectorAll('[role="group"] button')).find((b) =>
        b.textContent?.includes("Español"),
      )
      expect(autoLangButton).toBeDefined()
      await act(async () => {
        fireEvent.click(autoLangButton!)
      })
      expect(JSON.parse(localStorage.getItem(READER_STORAGE_KEYS.translateTo)!)).toEqual({ mode: "auto" })

      await waitFor(() => {
        expect(fetchedUrls.filter((u) => u.includes("/api/reader/locale"))).toHaveLength(1)
      })
      expect(storageSpy.calls.map(([key]) => key)).toEqual([
        READER_STORAGE_KEYS.ime,
        READER_STORAGE_KEYS.display,
        READER_STORAGE_KEYS.kanjiOpen,
        READER_STORAGE_KEYS.translateTo,
      ])
    } finally {
      storageSpy.restore()
      act(() => root?.unmount())
      container.remove()
    }
  })
})
