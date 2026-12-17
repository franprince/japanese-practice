import type { ReactNode } from "react"
import { CacheInvalidator } from "@/components/cache-invalidator"
import { Toaster } from "@/components/ui/sonner"
import { pageMetadata } from "@/lib/seo"

export const generateMetadata = pageMetadata({
  title: "Words Practice — Kana Romaji Drills",
  descriptionKey: "seo.words.description",
  path: "/words",
  keywords: ["kana words", "hiragana practice", "katakana practice", "romaji quiz"],
})

export default function WordsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <CacheInvalidator />
      {children}
      <Toaster />
    </>
  )
}
