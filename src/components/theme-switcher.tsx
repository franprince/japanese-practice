"use client"
import { useEffect, useId, useRef, useState } from "react"
import { ChevronDown, Palette } from "lucide-react"
import { DARK_THEMES, LIGHT_THEMES, THEME_SWATCHES, useTheme, type Theme } from "@/lib/theme"
import { useI18n } from "@/lib/i18n"
import { Button } from "@/components/ui/button"

const VIEWPORT_MARGIN = 16

const THEME_GROUPS: ReadonlyArray<{ titleKey: "themes.light.title" | "themes.dark.title"; options: readonly Theme[] }> = [
  { titleKey: "themes.light.title", options: LIGHT_THEMES },
  { titleKey: "themes.dark.title", options: DARK_THEMES },
]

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
          className="absolute right-0 top-full z-[110] mt-1.5 max-h-[75dvh] w-[344px] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border bg-popover p-3 text-popover-foreground shadow-lg sm:w-[376px]"
          onKeyDown={event => {
            event.stopPropagation()
            if (event.key === "Escape") {
              event.preventDefault()
              setOpen(false)
              triggerRef.current?.focus()
            }
          }}
        >
          {THEME_GROUPS.map((group, groupIndex) => (
            <div key={group.titleKey} className={groupIndex > 0 ? "mt-3" : undefined}>
              <p className="px-1 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t(group.titleKey)}
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {group.options.map(option => {
                  const swatch = THEME_SWATCHES[option]
                  return (
                    <button
                      key={option}
                      type="button"
                      aria-pressed={theme === option}
                      onClick={() => {
                        setTheme(option)
                        setOpen(false)
                        triggerRef.current?.focus()
                      }}
                      className="flex min-h-11 w-full flex-col justify-center rounded-lg border border-transparent px-2.5 py-1.5 text-left transition-colors hover:bg-secondary aria-pressed:border-primary aria-pressed:bg-secondary"
                    >
                      <span className="flex w-full items-center justify-between gap-1.5">
                        <span className="min-w-0 truncate text-xs font-semibold leading-tight">
                          {t(`themes.${option}.label`)}
                        </span>
                        <span aria-hidden="true" data-theme-swatches={option} className="flex shrink-0 items-center gap-1">
                          <span
                            className="size-2.5 rounded-full border border-foreground/25"
                            style={{ backgroundColor: swatch.background }}
                          />
                          <span
                            className="size-2.5 rounded-full border border-foreground/25"
                            style={{ backgroundColor: swatch.card }}
                          />
                          <span
                            className="size-2.5 rounded-full border border-foreground/25"
                            style={{ backgroundColor: swatch.primary }}
                          />
                        </span>
                      </span>
                      <span className="mt-0.5 block w-full truncate text-[11px] text-muted-foreground">
                        {t(`themes.${option}.description`)}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
