"use client"

import * as React from "react"
import { cn } from "@/lib/core"

export interface RadioOption<T extends string> {
  value: T
  content: React.ReactNode
  ariaLabel?: string
  disabled?: boolean
  detected?: boolean
  className?: string
}

export interface RadioOptionGroupProps<T extends string> {
  value: T
  onValueChange: (value: T) => void
  options: readonly RadioOption<T>[]
  ariaLabel?: string
  ariaLabelledBy?: string
  ariaDescribedBy?: string
  className?: string
  optionClassName?: string | ((option: RadioOption<T>, selected: boolean) => string)
}

/** WAI-ARIA radio group primitive with roving tabindex and wrap-around keyboard navigation. */
export function RadioOptionGroup<T extends string>({
  value,
  onValueChange,
  options,
  ariaLabel,
  ariaLabelledBy,
  ariaDescribedBy,
  className,
  optionClassName,
}: RadioOptionGroupProps<T>) {
  const buttonRefs = React.useRef<(HTMLButtonElement | null)[]>([])

  const enabledIndices = options
    .map((option, index) => (option.disabled ? -1 : index))
    .filter((index) => index !== -1)

  const selectedEnabledIndex = options.findIndex((option) => option.value === value && !option.disabled)
  const activeTabIndex = selectedEnabledIndex !== -1 ? selectedEnabledIndex : (enabledIndices[0] ?? -1)

  const moveFocusAndSelect = (targetIndex: number) => {
    const targetOption = options[targetIndex]
    if (!targetOption || targetOption.disabled) return
    onValueChange(targetOption.value)
    buttonRefs.current[targetIndex]?.focus()
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    if (enabledIndices.length === 0) return

    const currentPos = enabledIndices.indexOf(currentIndex)
    let nextIndex: number | undefined

    switch (event.key) {
      case "ArrowRight":
      case "ArrowDown": {
        const nextPos = currentPos === -1 ? 0 : (currentPos + 1) % enabledIndices.length
        nextIndex = enabledIndices[nextPos]
        break
      }
      case "ArrowLeft":
      case "ArrowUp": {
        const prevPos =
          currentPos === -1
            ? enabledIndices.length - 1
            : (currentPos - 1 + enabledIndices.length) % enabledIndices.length
        nextIndex = enabledIndices[prevPos]
        break
      }
      case "Home":
        nextIndex = enabledIndices[0]
        break
      case "End":
        nextIndex = enabledIndices[enabledIndices.length - 1]
        break
      default:
        return
    }

    if (nextIndex === undefined) return
    event.preventDefault()
    moveFocusAndSelect(nextIndex)
  }

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
      className={className}
    >
      {options.map((option, index) => {
        const isSelected = option.value === value
        return (
          <button
            key={option.value}
            ref={(element) => {
              buttonRefs.current[index] = element
            }}
            type="button"
            role="radio"
            aria-checked={isSelected}
            aria-label={option.ariaLabel}
            disabled={option.disabled}
            data-detected={option.detected || undefined}
            tabIndex={index === activeTabIndex ? 0 : -1}
            onClick={() => {
              if (!option.disabled) onValueChange(option.value)
            }}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={cn(
              typeof optionClassName === "function" ? optionClassName(option, isSelected) : optionClassName,
              option.className,
            )}
          >
            {option.content}
          </button>
        )
      })}
    </div>
  )
}
