import { afterEach, describe, expect, it } from "bun:test"
import {
  DARK_THEMES,
  DEFAULT_THEME,
  LIGHT_THEMES,
  NOTEBOOK_CJK_CORE_FONTS_HREF,
  NOTEBOOK_CJK_CORE_FONTS_LINK_ID,
  NOTEBOOK_CJK_EXTENDED_FONTS_HREF,
  NOTEBOOK_CJK_EXTENDED_FONTS_LINK_ID,
  THEME_BOOTSTRAP_SCRIPT,
  THEME_STORAGE_KEY,
  VALID_THEMES,
  isDarkTheme,
  isNotebookTheme,
  isTheme,
  needsExtendedCjkFonts,
} from "../constants"

function setTestPath(route: string) {
  const win = window as unknown as { happyDOM?: { setURL: (url: string) => void } }
  win.happyDOM?.setURL(`http://localhost:3000${route}`)
}

afterEach(() => {
  localStorage.clear()
  document.documentElement.setAttribute("data-theme", DEFAULT_THEME)
  setTestPath("/")
})

describe("theme constants and validation", () => {
  it("exports notebook as default and includes all eleven themes", () => {
    expect(DEFAULT_THEME).toBe("notebook")
    expect(VALID_THEMES).toHaveLength(11)
    expect(LIGHT_THEMES).toEqual(["notebook", "daylight", "lavender", "mint"])
    expect(DARK_THEMES).toEqual([
      "notebook-dark",
      "notebook-indigo",
      "midnight",
      "sakura",
      "ocean",
      "forest",
      "sunset",
    ])
  })

  it("validates only known theme names", () => {
    for (const theme of VALID_THEMES) {
      expect(isTheme(theme)).toBe(true)
    }
    for (const invalid of [null, "", "default", "dark", "light", "unknown"]) {
      expect(isTheme(invalid)).toBe(false)
    }
  })

  it("maps light and dark themes accurately for toast surfaces", () => {
    for (const theme of LIGHT_THEMES) {
      expect(isDarkTheme(theme)).toBe(false)
    }
    for (const theme of DARK_THEMES) {
      expect(isDarkTheme(theme)).toBe(true)
    }
  })

  it("identifies notebook theme variants by prefix", () => {
    for (const theme of VALID_THEMES) {
      expect(isNotebookTheme(theme)).toBe(theme.startsWith("notebook"))
    }
  })

  it("exports content-hashed core and extended notebook CJK stylesheet URLs", () => {
    expect(NOTEBOOK_CJK_CORE_FONTS_HREF).toMatch(/^\/fonts\/[a-f0-9]{12}\/notebook-cjk-core\.css$/)
    expect(NOTEBOOK_CJK_EXTENDED_FONTS_HREF).toMatch(/^\/fonts\/[a-f0-9]{12}\/notebook-cjk-extended\.css$/)
  })

  it("gates extended CJK fonts strictly to kanji-capable routes", () => {
    for (const route of ["/words", "/words/", "/words/session", "/kanji", "/kanji/", "/analyzer", "/analyzer/"]) {
      expect(needsExtendedCjkFonts(route)).toBe(true)
    }
    for (const route of ["/", "/numbers", "/dates", "/_not-found", "/words-other", "", null, undefined]) {
      expect(needsExtendedCjkFonts(route)).toBe(false)
    }
  })
})

describe("THEME_BOOTSTRAP_SCRIPT", () => {
  const coreLinks = () => document.head.querySelectorAll(`#${NOTEBOOK_CJK_CORE_FONTS_LINK_ID}`)
  const extendedLinks = () => document.head.querySelectorAll(`#${NOTEBOOK_CJK_EXTENDED_FONTS_LINK_ID}`)

  afterEach(() => {
    localStorage.clear()
    setTestPath("/")
    for (const link of [...Array.from(coreLinks()), ...Array.from(extendedLinks())]) {
      link.remove()
    }
  })

  it("injects only the core CJK stylesheet on non-kanji routes for notebook themes", () => {
    for (const route of ["/", "/numbers", "/dates", "/_not-found"]) {
      for (const link of [...Array.from(coreLinks()), ...Array.from(extendedLinks())]) link.remove()
      setTestPath(route)
      document.documentElement.setAttribute("data-theme", DEFAULT_THEME)
      localStorage.setItem(THEME_STORAGE_KEY, "notebook-indigo")

      new Function(THEME_BOOTSTRAP_SCRIPT)()
      new Function(THEME_BOOTSTRAP_SCRIPT)()

      expect(coreLinks()).toHaveLength(1)
      expect(coreLinks()[0]?.getAttribute("href")).toBe(NOTEBOOK_CJK_CORE_FONTS_HREF)
      expect(coreLinks()[0]?.getAttribute("rel")).toBe("stylesheet")
      expect(extendedLinks()).toHaveLength(0)
    }
  })

  it("injects both core and extended CJK stylesheets on kanji-capable routes for notebook themes", () => {
    for (const route of ["/words", "/kanji", "/analyzer"]) {
      for (const link of [...Array.from(coreLinks()), ...Array.from(extendedLinks())]) link.remove()
      setTestPath(route)
      document.documentElement.setAttribute("data-theme", DEFAULT_THEME)
      localStorage.setItem(THEME_STORAGE_KEY, "notebook")

      new Function(THEME_BOOTSTRAP_SCRIPT)()
      new Function(THEME_BOOTSTRAP_SCRIPT)()

      expect(coreLinks()).toHaveLength(1)
      expect(coreLinks()[0]?.getAttribute("href")).toBe(NOTEBOOK_CJK_CORE_FONTS_HREF)
      expect(coreLinks()[0]?.getAttribute("media")).not.toBe("print")
      expect(extendedLinks()).toHaveLength(1)
      const extLink = extendedLinks()[0] as HTMLLinkElement
      expect(extLink.getAttribute("href")).toBe(NOTEBOOK_CJK_EXTENDED_FONTS_HREF)
      expect(extLink.getAttribute("rel")).toBe("stylesheet")
      expect(extLink.media).toBe("print")

      extLink.dispatchEvent(new Event("load"))
      expect(extLink.media).toBe("all")
    }
  })

  it("activates extended CJK stylesheet immediately when already loaded from cache", () => {
    setTestPath("/kanji")
    document.documentElement.setAttribute("data-theme", DEFAULT_THEME)
    localStorage.setItem(THEME_STORAGE_KEY, "notebook")

    const originalCreateElement = document.createElement.bind(document)
    document.createElement = ((tagName: string, options?: ElementCreationOptions) => {
      const el = originalCreateElement(tagName, options)
      if (tagName.toLowerCase() === "link") {
        Object.defineProperty(el, "sheet", {
          configurable: true,
          get: () => ({}),
        })
      }
      return el
    }) as typeof document.createElement

    try {
      new Function(THEME_BOOTSTRAP_SCRIPT)()
      const extLink = extendedLinks()[0] as HTMLLinkElement
      expect(extLink).toBeDefined()
      expect(extLink.media).toBe("all")
    } finally {
      document.createElement = originalCreateElement
    }
  })

  it("does not load either CJK stylesheet for a saved non-notebook theme even on kanji routes", () => {
    setTestPath("/kanji")
    document.documentElement.setAttribute("data-theme", DEFAULT_THEME)
    localStorage.setItem(THEME_STORAGE_KEY, "midnight")

    new Function(THEME_BOOTSTRAP_SCRIPT)()

    expect(coreLinks()).toHaveLength(0)
    expect(extendedLinks()).toHaveLength(0)
  })

  it("applies a valid saved theme to documentElement before paint", () => {
    document.documentElement.setAttribute("data-theme", DEFAULT_THEME)
    localStorage.setItem(THEME_STORAGE_KEY, "notebook-dark")

    new Function(THEME_BOOTSTRAP_SCRIPT)()

    expect(document.documentElement.getAttribute("data-theme")).toBe("notebook-dark")
  })

  it("keeps the default theme when storage is empty or holds an invalid value", () => {
    document.documentElement.setAttribute("data-theme", DEFAULT_THEME)
    localStorage.setItem(THEME_STORAGE_KEY, "invalid-theme")

    new Function(THEME_BOOTSTRAP_SCRIPT)()

    expect(document.documentElement.getAttribute("data-theme")).toBe(DEFAULT_THEME)
  })

  it("fails safely without throwing when localStorage is restricted", () => {
    document.documentElement.setAttribute("data-theme", DEFAULT_THEME)
    const originalGetItem = Storage.prototype.getItem
    Storage.prototype.getItem = () => {
      throw new Error("SecurityError")
    }
    try {
      expect(() => new Function(THEME_BOOTSTRAP_SCRIPT)()).not.toThrow()
      expect(document.documentElement.getAttribute("data-theme")).toBe(DEFAULT_THEME)
    } finally {
      Storage.prototype.getItem = originalGetItem
    }
  })
})
