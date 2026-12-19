"use client"

import {
  Fragment,
  createContext,
  useCallback,
  useContext,
  useState,
  type HTMLAttributes,
  type ReactNode,
} from "react"
import { LangText } from "@/components/ui/lang-text"

type LivePoliteness = "polite" | "assertive"
export interface LiveAnnouncementSegment {
  text: string
  lang?: string
}
export type LiveAnnouncementPart = string | LiveAnnouncementSegment
export type LiveAnnouncement = string | readonly LiveAnnouncementPart[]
export type AnnounceFn = (message: LiveAnnouncement, politeness?: LivePoliteness) => void

interface ChannelState {
  slots: [ReactNode, ReactNode]
  sequence: number
  last: string
  turn: 0 | 1
}

const initialChannel = (): ChannelState => ({ slots: [null, null], turn: 1, sequence: 0, last: "" })

const LiveAnnouncerContext = createContext<AnnounceFn>(() => {})

function normalizeAnnouncement(rawMessage: LiveAnnouncement): {
  dedupeKey: string
  render: (sequence: number) => ReactNode
} | null {
  if (typeof rawMessage === "string") {
    const message = rawMessage.trim()
    if (!message) return null
    return {
      dedupeKey: message,
      render: (sequence) => <span key={sequence}>{message}</span>,
    }
  }

  const parts = rawMessage
    .map((part): LiveAnnouncementSegment => (typeof part === "string" ? { text: part } : part))
    .filter((part) => part.text.length > 0)

  const dedupeKey = parts.map((part) => part.text).join("").trim()
  if (!dedupeKey) return null

  return {
    dedupeKey,
    render: (sequence) => (
      <span key={sequence}>
        {parts.map((part, index) => {
          const lang = part.lang?.trim()
          return lang ? (
            <LangText key={index} lang={lang}>
              {part.text}
            </LangText>
          ) : (
            <Fragment key={index}>{part.text}</Fragment>
          )
        })}
      </span>
    ),
  }
}

export function LiveAnnouncerProvider({ children }: { children: ReactNode }) {
  const [polite, setPolite] = useState<ChannelState>(initialChannel)
  const [assertive, setAssertive] = useState<ChannelState>(initialChannel)
  const announce = useCallback<AnnounceFn>((rawMessage, politeness = "polite") => {
    const normalized = normalizeAnnouncement(rawMessage)
    if (!normalized) return

    const setChannel = politeness === "assertive" ? setAssertive : setPolite

    setChannel(previous => {
      const turn = previous.turn === 0 ? 1 : 0
      const slots: ChannelState["slots"] = [...previous.slots]
      // Preserve simultaneous distinct messages. A new child also makes A → B → A
      // a DOM mutation without scheduling work during a React state update.
      const sequence = previous.sequence + 1
      if (previous.last === normalized.dedupeKey) slots[previous.turn] = null
      slots[turn] = normalized.render(sequence)
      return { slots, turn, sequence, last: normalized.dedupeKey }
    })
  }, [])

  return (
    <LiveAnnouncerContext value={announce}>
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
    </LiveAnnouncerContext>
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
