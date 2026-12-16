"use client"

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode,
} from "react"

export type LivePoliteness = "polite" | "assertive"
export type AnnounceFn = (message: string, politeness?: LivePoliteness) => void

interface ChannelState {
  slots: [string, string]
  turn: 0 | 1
}

const initialChannel = (): ChannelState => ({ slots: ["", ""], turn: 1 })

const LiveAnnouncerContext = createContext<AnnounceFn>(() => {})

export function LiveAnnouncerProvider({ children }: { children: ReactNode }) {
  const [polite, setPolite] = useState<ChannelState>(initialChannel)
  const [assertive, setAssertive] = useState<ChannelState>(initialChannel)
  const framesRef = useRef<{ polite: number | null; assertive: number | null }>({
    polite: null,
    assertive: null,
  })

  useEffect(() => {
    const frames = framesRef.current
    return () => {
      if (typeof cancelAnimationFrame === "function") {
        if (frames.polite !== null) cancelAnimationFrame(frames.polite)
        if (frames.assertive !== null) cancelAnimationFrame(frames.assertive)
      }
    }
  }, [])

  const announce = useCallback<AnnounceFn>((rawMessage, politeness = "polite") => {
    const message = rawMessage.trim()
    if (!message) return

    const setChannel = politeness === "assertive" ? setAssertive : setPolite

    if (framesRef.current[politeness] !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(framesRef.current[politeness]!)
      framesRef.current[politeness] = null
    }

    setChannel((previous) => {
      const nextTurn: 0 | 1 = previous.turn === 0 ? 1 : 0
      const otherTurn: 0 | 1 = previous.turn
      const nextSlots: [string, string] = [...previous.slots]

      // Clear the inactive slot if it holds the identical message so repeated
      // announcements always mutate a different slot cleanly.
      if (nextSlots[otherTurn] === message) {
        nextSlots[otherTurn] = ""
      }

      if (nextSlots[nextTurn] === message) {
        // Target slot already holds the same message (e.g., A -> B -> A):
        // clear now and re-insert on the next animation frame so ATs re-announce.
        nextSlots[nextTurn] = ""
        if (typeof requestAnimationFrame === "function") {
          framesRef.current[politeness] = requestAnimationFrame(() => {
            framesRef.current[politeness] = null
            setChannel((current) => {
              const updated: [string, string] = [...current.slots]
              updated[nextTurn] = message
              return { slots: updated, turn: nextTurn }
            })
          })
        } else {
          nextSlots[nextTurn] = message
        }
        return { slots: nextSlots, turn: nextTurn }
      }

      nextSlots[nextTurn] = message
      return { slots: nextSlots, turn: nextTurn }
    })
  }, [])

  return (
    <LiveAnnouncerContext.Provider value={announce}>
      {children}
      <div className="sr-only" data-live-announcer="">
        <div role="status" aria-live="polite" aria-atomic="true">
          {polite.slots[0]}
        </div>
        <div role="status" aria-live="polite" aria-atomic="true">
          {polite.slots[1]}
        </div>
        <div role="alert" aria-live="assertive" aria-atomic="true">
          {assertive.slots[0]}
        </div>
        <div role="alert" aria-live="assertive" aria-atomic="true">
          {assertive.slots[1]}
        </div>
      </div>
    </LiveAnnouncerContext.Provider>
  )
}

export function useAnnounce(): AnnounceFn {
  return useContext(LiveAnnouncerContext)
}

export interface LiveRegionProps extends HTMLAttributes<HTMLElement> {
  politeness?: LivePoliteness
  role?: "status" | "alert"
  atomic?: boolean
  as?: "div" | "p" | "span"
  children?: ReactNode
}

export function LiveRegion({
  politeness,
  role,
  atomic = true,
  as: Component = "div",
  children,
  ...props
}: LiveRegionProps) {
  const resolvedRole = role ?? (politeness === "assertive" ? "alert" : "status")
  const resolvedPoliteness = politeness ?? (resolvedRole === "alert" ? "assertive" : "polite")

  return (
    <Component
      role={resolvedRole}
      aria-live={resolvedPoliteness}
      aria-atomic={atomic}
      {...props}
    >
      {children}
    </Component>
  )
}
