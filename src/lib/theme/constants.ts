import type { Theme } from "@/types/ui"
import {
  NOTEBOOK_CJK_CORE_FONTS_HREF,
  NOTEBOOK_CJK_EXTENDED_FONTS_HREF,
  NOTEBOOK_CJK_FONTS_VERSION,
} from "./cjk-fonts.generated"

export {
  NOTEBOOK_CJK_CORE_FONTS_HREF,
  NOTEBOOK_CJK_EXTENDED_FONTS_HREF,
  NOTEBOOK_CJK_FONTS_VERSION,
}

export const THEME_STORAGE_KEY = "theme"
export const DEFAULT_THEME: Theme = "notebook"
export const NOTEBOOK_CJK_CORE_FONTS_LINK_ID = "notebook-cjk-core-fonts"
export const NOTEBOOK_CJK_EXTENDED_FONTS_LINK_ID = "notebook-cjk-extended-fonts"

/** Routes that render arbitrary kanji and require the extended CJK font stylesheet. */
export const EXTENDED_CJK_ROUTES = ["/words", "/kanji", "/analyzer"] as const

export const LIGHT_THEMES = [
  "notebook",
  "daylight",
  "lavender",
  "mint",
] as const satisfies readonly Theme[]

export const DARK_THEMES = [
  "notebook-dark",
  "notebook-indigo",
  "midnight",
  "sakura",
  "ocean",
  "forest",
  "sunset",
] as const satisfies readonly Theme[]

export const VALID_THEMES = [
  ...LIGHT_THEMES,
  ...DARK_THEMES,
] as const satisfies readonly Theme[]

const DARK_THEME_SET: ReadonlySet<Theme> = new Set<Theme>(DARK_THEMES)
const VALID_THEME_SET: ReadonlySet<string> = new Set<string>(VALID_THEMES)

export const isTheme = (value: string | null): value is Theme =>
  value !== null && VALID_THEME_SET.has(value)

export const isDarkTheme = (theme: Theme): boolean => DARK_THEME_SET.has(theme)

export const isNotebookTheme = (theme: Theme): boolean => theme.startsWith("notebook")

export const needsExtendedCjkFonts = (pathname: string | null | undefined): boolean => {
  if (!pathname) return false
  for (const route of EXTENDED_CJK_ROUTES) {
    if (pathname === route || pathname.startsWith(`${route}/`)) return true
  }
  return false
}

export const THEME_BOOTSTRAP_SCRIPT = `(function(){var d=document.documentElement;try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(t&&${JSON.stringify(VALID_THEMES)}.indexOf(t)!==-1){d.setAttribute("data-theme",t)}}catch(e){}try{if((d.getAttribute("data-theme")||"").indexOf("notebook")===0){var a=function(i,h,n){if(!document.getElementById(i)){var l=document.createElement("link");l.id=i;l.rel="stylesheet";if(n){l.media="print";l.onload=function(){l.onload=null;l.media="all"}}l.href=h;document.head.appendChild(l);if(n&&l.sheet){l.onload=null;l.media="all"}}};a(${JSON.stringify(NOTEBOOK_CJK_CORE_FONTS_LINK_ID)},${JSON.stringify(NOTEBOOK_CJK_CORE_FONTS_HREF)});var p=location.pathname,r=${JSON.stringify(EXTENDED_CJK_ROUTES)};for(var k=0;k<r.length;k++){if(p===r[k]||p.indexOf(r[k]+"/")===0){a(${JSON.stringify(NOTEBOOK_CJK_EXTENDED_FONTS_LINK_ID)},${JSON.stringify(NOTEBOOK_CJK_EXTENDED_FONTS_HREF)},1);break}}}}catch(e){}})()`
