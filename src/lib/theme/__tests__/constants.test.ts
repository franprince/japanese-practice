import { afterEach, describe, expect, it } from "bun:test"
import {
  DARK_THEMES,
  DEFAULT_THEME,
  LIGHT_THEMES,
  THEME_BOOTSTRAP_SCRIPT,
  THEME_STORAGE_KEY,
  VALID_THEMES,
  isDarkTheme,
  isNotebookTheme,
  isTheme,
} from "../constants"

afterEach(() => {
  localStorage.clear()
  document.documentElement.setAttribute("data-theme", DEFAULT_THEME)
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
})

describe("THEME_BOOTSTRAP_SCRIPT", () => {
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
