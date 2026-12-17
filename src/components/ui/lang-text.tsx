import type { ComponentPropsWithoutRef } from "react"
import type { Language } from "@/lib/i18n/translations"

export interface LangTextProps extends Omit<ComponentPropsWithoutRef<"span">, "lang"> {
  lang?: Language | (string & {})
}

/**
 * Lightweight inline wrapper for tagging language changes (WCAG 2.2 SC 3.1.2 / Technique H58).
 */
export function LangText({ lang, children, ...props }: LangTextProps) {
  const normalizedLang = lang?.trim() || undefined
  return (
    <span lang={normalizedLang} {...props}>
      {children}
    </span>
  )
}
