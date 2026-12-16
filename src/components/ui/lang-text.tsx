import type { ComponentPropsWithoutRef } from "react"
import type { Language } from "@/lib/i18n/translations"

export interface LangTextProps extends Omit<ComponentPropsWithoutRef<"span">, "lang"> {
  lang?: Language
}

/**
 * Lightweight inline wrapper for tagging language changes (WCAG 2.2 SC 3.1.2 / Technique H58).
 */
export function LangText({ lang, children, ...props }: LangTextProps) {
  return (
    <span lang={lang} {...props}>
      {children}
    </span>
  )
}
