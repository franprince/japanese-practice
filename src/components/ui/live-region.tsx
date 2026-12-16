"use client"

import {
  createContext,
  useCallback,
  useContext,
  useState,
  type HTMLAttributes,
  type ReactNode,
} from "react"

export type LivePoliteness = "polite" | "assertive"
export type AnnounceFn = (message: string, politeness?: LivePoliteness) => void

interface ChannelState {
  slots: [ReactNode, ReactNode]
  sequence: number
  last: string
  turn: 0 | 1
}

const initialChannel = (): ChannelState => ({ slots: [null, null], turn: 1, sequence: 0, last: "" })

const LiveAnnouncerContext = createContext<AnnounceFn>(() => {})

export function LiveAnnouncerProvider({ children }: { children: ReactNode }) {
  const [polite, setPolite] = useState<ChannelState>(initialChannel)
  const [assertive, setAssertive] = useState<ChannelState>(initialChannel)
  const announce = useCallback<AnnounceFn>((rawMessage, politeness = "polite") => {
    const message = rawMessage.trim()
    if (!message) return

    const setChannel = politeness === "assertive" ? setAssertive : setPolite

    setChannel(previous => {
      const turn = previous.turn === 0 ? 1 : 0
      const slots: ChannelState["slots"] = [...previous.slots]
      // Preserve simultaneous distinct messages. A new child also makes A → B → A
      // a DOM mutation without scheduling work during a React state update.
      const sequence = previous.sequence + 1
      if (previous.last === message) slots[previous.turn] = null
      slots[turn] = <span key={sequence}>{message}</span>
      return { slots, turn, sequence, last: message }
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
