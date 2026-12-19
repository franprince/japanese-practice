"use client"

import { useEffect, useRef } from "react"
import type { RefObject } from "react"

export type FocusTarget = RefObject<HTMLElement | null> | (() => HTMLElement | null)

export interface UseGameFocusHandoffOptions {
  /** Whether the round result (and Next button) is currently displayed. */
  showResult: boolean
  /** Whether advancing / interacting is disabled (e.g. session complete). */
  nextDisabled?: boolean
  /** Whether automatic focus management should be suppressed (e.g. modal open). */
  suppressFocus?: boolean
  /** Optional container ref for the active game card (falls back to closest [data-game-card]). */
  containerRef?: RefObject<HTMLElement | null>
  /** Ref to the Next button rendered while showResult is true. */
  nextButtonRef: RefObject<HTMLButtonElement | null>
  /** Ref or getter for the primary interactive control to focus when returning to question state. */
  returnFocusTarget?: FocusTarget
  /** Whether the game card's interactive controls are mounted and ready to receive focus. */
  isReady?: boolean
  /** Optional round identifier; records the first ready round without focusing and focuses returnFocusTarget on subsequent round changes. */
  roundKey?: string | number | null
  /** Focus returnFocusTarget once the card becomes ready after mounting (e.g. restarting from SessionSummaryCard). */
  focusOnMount?: boolean
}

function resolveTarget(target?: FocusTarget): HTMLElement | null {
  if (!target) return null
  return typeof target === "function" ? target() : target.current
}

function isElementDisabled(element: HTMLElement): boolean {
  return "disabled" in element && Boolean((element as HTMLButtonElement | HTMLInputElement).disabled)
}

function canTransferFocus(container: HTMLElement | null): boolean {
  if (typeof document === "undefined") return false
  const active = document.activeElement
  if (!active || !active.isConnected || active === document.body || active === document.documentElement) {
    return true
  }
  return Boolean(container?.contains(active))
}

export function useGameFocusHandoff({
  showResult,
  nextDisabled = false,
  suppressFocus = false,
  containerRef,
  nextButtonRef,
  returnFocusTarget,
  isReady = true,
  roundKey,
  focusOnMount = false,
}: UseGameFocusHandoffOptions) {
  const prevShowResultRef = useRef(showResult)
  const prevDisabledRef = useRef(nextDisabled)
  const prevRoundKeyRef = useRef<string | number | null | undefined>(undefined)
  const pendingReturnFocusRef = useRef(focusOnMount)
  const returnTargetRef = useRef(returnFocusTarget)

  useEffect(() => {
    returnTargetRef.current = returnFocusTarget
  })

  useEffect(() => {
    const prevShowResult = prevShowResultRef.current
    const prevDisabled = prevDisabledRef.current
    const prevRoundKey = prevRoundKeyRef.current
    prevShowResultRef.current = showResult
    prevDisabledRef.current = nextDisabled

    let roundChanged = false
    if (isReady && roundKey !== undefined && roundKey !== null) {
      if (prevRoundKey === undefined) {
        prevRoundKeyRef.current = roundKey
      } else if (prevRoundKey !== roundKey) {
        prevRoundKeyRef.current = roundKey
        roundChanged = true
      }
    }

    if (suppressFocus || nextDisabled) {
      pendingReturnFocusRef.current = false
      return
    }

    const resolveContainer = (fallbackEl: HTMLElement | null) =>
      containerRef?.current ??
      (fallbackEl?.closest("[data-game-card]") as HTMLElement | null) ??
      null

    // Question -> Result: move focus to the newly mounted Next button
    if (!prevShowResult && showResult) {
      pendingReturnFocusRef.current = false
      const frame = requestAnimationFrame(() => {
        const nextButton = nextButtonRef.current
        if (nextButton && !nextButton.disabled && canTransferFocus(resolveContainer(nextButton))) {
          nextButton.focus()
        }
      })
      return () => cancelAnimationFrame(frame)
    }

    // Result -> Question, Session Restart (nextDisabled: true -> false), or post-mount round change
    if (
      (prevShowResult && !showResult) ||
      (prevDisabled && !nextDisabled && !showResult) ||
      (roundChanged && !showResult)
    ) {
      pendingReturnFocusRef.current = true
    }

    if (pendingReturnFocusRef.current && !showResult && isReady) {
      const frame = requestAnimationFrame(() => {
        const target = resolveTarget(returnTargetRef.current)
        if (target && !isElementDisabled(target)) {
          pendingReturnFocusRef.current = false
          if (canTransferFocus(resolveContainer(target))) {
            target.focus()
          }
        }
      })
      return () => cancelAnimationFrame(frame)
    }
  }, [showResult, nextDisabled, suppressFocus, containerRef, nextButtonRef, isReady, roundKey])
}
