"use client"

import { createContext, useCallback, useContext, useEffect, useRef, type ReactNode } from "react"
import { usePathname } from "next/navigation"
import { useStoredPreference } from "@/hooks/use-stored-preference"


import type { Theme } from "@/types/ui"
import {
  DEFAULT_THEME,
  NOTEBOOK_CJK_CORE_FONTS_HREF,
  NOTEBOOK_CJK_CORE_FONTS_LINK_ID,
  NOTEBOOK_CJK_EXTENDED_FONTS_HREF,
  NOTEBOOK_CJK_EXTENDED_FONTS_LINK_ID,
  THEME_STORAGE_KEY,
  isNotebookTheme,
  isTheme,
  needsExtendedCjkFonts,
} from "./constants"

export type { Theme } from "@/types/ui"

interface ThemeContextType {
  theme: Theme
  setTheme: (theme: Theme) => void
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined)

function readStoredTheme(): Theme | null {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY)
    return isTheme(saved) ? saved : null
  } catch {
    return null
  }
}

function ensureStylesheetLoaded(linkId: string, href: string) {
  if (document.getElementById(linkId)) return
  const existing = document.head.querySelector(`link[rel="stylesheet"][href="${href}"]`)
  if (existing) return

  const link = document.createElement("link")
  link.id = linkId
  link.rel = "stylesheet"
  link.href = href
  document.head.appendChild(link)
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setStoredTheme] = useStoredPreference<Theme>(THEME_STORAGE_KEY, DEFAULT_THEME, isTheme)
  const pathname = usePathname()
  const hasExplicitChangeRef = useRef(false)

  const setTheme = useCallback((next: Theme) => {
    hasExplicitChangeRef.current = true
    setStoredTheme(next)
  }, [setStoredTheme])

  useEffect(() => {
    // During the initial hydration commit, useSyncExternalStore may still report DEFAULT_THEME
    // before switching to the client snapshot; read localStorage so non-notebook themes never
    // trigger a spurious CJK font stylesheet request.
    const effectiveTheme = !hasExplicitChangeRef.current ? (readStoredTheme() ?? theme) : theme
    document.documentElement.setAttribute("data-theme", effectiveTheme)
    if (isNotebookTheme(effectiveTheme)) {
      ensureStylesheetLoaded(NOTEBOOK_CJK_CORE_FONTS_LINK_ID, NOTEBOOK_CJK_CORE_FONTS_HREF)
      const currentPath = pathname ?? (typeof window !== "undefined" ? window.location.pathname : null)
      if (needsExtendedCjkFonts(currentPath)) {
        ensureStylesheetLoaded(NOTEBOOK_CJK_EXTENDED_FONTS_LINK_ID, NOTEBOOK_CJK_EXTENDED_FONTS_HREF)
      }
    }
  }, [theme, pathname])

  return (
    <ThemeContext value={{ theme, setTheme }}>
      {children}
    </ThemeContext>
  )
}

export function useTheme() {
  const context = useContext(ThemeContext)
  if (context === undefined) {
    throw new Error("useTheme must be used within a ThemeProvider")
  }
  return context
}
