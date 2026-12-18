import { createContext } from 'react'

/** The kanji the side panel shows (wide screens only); chips for it are marked as open. */
export const ActiveKanji = createContext<string | undefined>(undefined)
