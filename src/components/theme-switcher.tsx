"use client"
import { useEffect, useId, useRef, useState } from "react"
import { ChevronDown, Palette } from "lucide-react"
import { useTheme, type Theme } from "@/lib/theme"
import { useI18n } from "@/lib/i18n"
import { Button } from "@/components/ui/button"

// Notebook is the default theme. The old dark default is now "midnight"; a stored "default" no longer validates, so those users fall back to Notebook.
const themes: Theme[] = ["notebook", "daylight", "lavender", "mint", "notebook-dark", "notebook-indigo", "midnight", "sakura", "ocean", "forest", "sunset"]
const firstDarkIndex = themes.indexOf("notebook-dark")
const VIEWPORT_MARGIN = 16

export function ThemeSwitcher() {
  const { theme, setTheme } = useTheme()
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const containerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const themeLabel = t(`themes.${theme}.label`)
  const prefix = t("themes.prefix")

  useEffect(() => {
    if (!open) return

    const updatePosition = () => {
      const container = containerRef.current
      const panel = panelRef.current
      if (!container || !panel) return
      const panelWidth = panel.offsetWidth
      const viewportWidth = window.innerWidth
      if (!panelWidth || !viewportWidth) {
        panel.style.transform = ""
        return
      }
      const idealLeft = container.getBoundingClientRect().right - panelWidth
      const maxLeft = Math.max(VIEWPORT_MARGIN, viewportWidth - VIEWPORT_MARGIN - panelWidth)
      const clampedLeft = Math.max(VIEWPORT_MARGIN, Math.min(idealLeft, maxLeft))
      const shiftX = clampedLeft - idealLeft
      panel.style.transform = shiftX ? `translateX(${shiftX}px)` : ""
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault()
        event.stopPropagation()
        setOpen(false)
        triggerRef.current?.focus()
      }
    }

    updatePosition()
    panelRef.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus()
    document.addEventListener("pointerdown", handlePointerDown)
    document.addEventListener("keydown", handleKeyDown)
    window.addEventListener("resize", updatePosition)
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown)
      document.removeEventListener("keydown", handleKeyDown)
      window.removeEventListener("resize", updatePosition)
    }
  }, [open])

  return (
    <div
      ref={containerRef}
      className="relative inline-block"
      onBlur={event => {
        const nextFocus = event.relatedTarget as Node | null
        if (open && nextFocus && !containerRef.current?.contains(nextFocus)) {
          setOpen(false)
        }
      }}
    >
      <Button
        ref={triggerRef}
        type="button"
        variant="ghost"
        aria-label={`${prefix}: ${themeLabel}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        data-state={open ? "open" : "closed"}
        onClick={() => setOpen(prev => !prev)}
        className="theme-trigger min-h-11 gap-1.5 px-2.5 text-sm"
      >
        <Palette className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span><span className="font-normal text-muted-foreground">{prefix}:</span> {themeLabel}</span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </Button>
      {open && (
        <div
          ref={panelRef}
          id={panelId}
          role="dialog"
          aria-label={prefix}
          className="absolute right-0 top-full z-[110] mt-1.5 max-h-[70dvh] w-64 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border bg-popover p-2 text-popover-foreground shadow-lg"
          onKeyDown={event => {
            event.stopPropagation()
            if (event.key === "Escape") {
              event.preventDefault()
              setOpen(false)
              triggerRef.current?.focus()
            }
          }}
        >
          {themes.map((option, index) => (
            <div key={option}>
              {(index === 0 || index === firstDarkIndex) && (
                <p className="px-3 py-2 text-sm font-semibold text-muted-foreground">
                  {t(index === 0 ? "themes.light.title" : "themes.dark.title")}
                </p>
              )}
              <button
                type="button"
                aria-pressed={theme === option}
                onClick={() => {
                  setTheme(option)
                  setOpen(false)
                  triggerRef.current?.focus()
                }}
                className="min-h-11 w-full rounded-lg px-3 py-2 text-left hover:bg-secondary aria-pressed:bg-secondary"
              >
                <span className="block text-sm font-medium">{t(`themes.${option}.label`)}</span>
                <span className="block text-xs text-muted-foreground">{t(`themes.${option}.description`)}</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
