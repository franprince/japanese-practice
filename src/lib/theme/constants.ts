import type { Theme } from "@/types/ui"
import { NOTEBOOK_CJK_FONTS_HREF, NOTEBOOK_CJK_FONTS_VERSION } from "./cjk-fonts.generated"

export { NOTEBOOK_CJK_FONTS_HREF, NOTEBOOK_CJK_FONTS_VERSION }

export const THEME_STORAGE_KEY = "theme"
export const DEFAULT_THEME: Theme = "notebook"
export const NOTEBOOK_CJK_FONTS_LINK_ID = "notebook-cjk-fonts"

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

export const THEME_BOOTSTRAP_SCRIPT = `(function(){var d=document.documentElement;try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(t&&${JSON.stringify(VALID_THEMES)}.indexOf(t)!==-1){d.setAttribute("data-theme",t)}}catch(e){}try{if((d.getAttribute("data-theme")||"").indexOf("notebook")===0&&!document.getElementById(${JSON.stringify(NOTEBOOK_CJK_FONTS_LINK_ID)})){var l=document.createElement("link");l.id=${JSON.stringify(NOTEBOOK_CJK_FONTS_LINK_ID)};l.rel="stylesheet";l.href=${JSON.stringify(NOTEBOOK_CJK_FONTS_HREF)};document.head.appendChild(l)}}catch(e){}})()`
