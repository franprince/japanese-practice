
export interface DayData {
  reading: string
  romaji: string
  altReadings?: string[]
  altRomaji?: string[]
}

const irregularDays: Record<number, DayData> = {
  1: { reading: "ついたち", romaji: "tsuitachi" },
  2: { reading: "ふつか", romaji: "futsuka" },
  3: { reading: "みっか", romaji: "mikka" },
  4: { reading: "よっか", romaji: "yokka" },
  5: { reading: "いつか", romaji: "itsuka" },
  6: { reading: "むいか", romaji: "muika" },
  7: { reading: "なのか", romaji: "nanoka" },
  8: { reading: "ようか", romaji: "youka" },
  9: { reading: "ここのか", romaji: "kokonoka" },
  10: { reading: "とおか", romaji: "tooka" },
  14: { reading: "じゅうよっか", romaji: "juuyokka" },
  20: { reading: "はつか", romaji: "hatsuka" },
  24: { reading: "にじゅうよっか", romaji: "nijuuyokka" },
}

const alternateDayReadings: Record<number, { altReadings: string[]; altRomaji: string[] }> = {
  17: { altReadings: ["じゅうななにち"], altRomaji: ["juunananichi"] },
  19: { altReadings: ["じゅうくにち"], altRomaji: ["juukunichi"] },
  27: { altReadings: ["にじゅうななにち"], altRomaji: ["nijuunananichi"] },
  29: { altReadings: ["にじゅうくにち"], altRomaji: ["nijuukunichi"] },
}

const KANJI_DIGITS = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九"] as const

function dayToKanji(day: number): string {
  if (day < 10) return KANJI_DIGITS[day]!
  const tens = Math.floor(day / 10)
  const ones = day % 10
  return `${tens === 1 ? "" : KANJI_DIGITS[tens]!}十${KANJI_DIGITS[ones]!}`
}

function getDayData(day: number): DayData {
  if (irregularDays[day]) return irregularDays[day]

  const numReadings = ["", "いち", "に", "さん", "よん", "ご", "ろく", "しち", "はち", "きゅう", "じゅう"]
  const romajiNums = ["", "ichi", "ni", "san", "yon", "go", "roku", "shichi", "hachi", "kyuu", "juu"]

  let reading = ""
  let romaji = ""

  if (day >= 10) {
    if (day === 10) { 
      reading = "じゅう"
      romaji = "juu"
    } else if (day < 20) {
      reading = "じゅう" + numReadings[day - 10]
      romaji = "juu" + romajiNums[day - 10]
    } else {
      const tens = Math.floor(day / 10)
      const ones = day % 10
      reading = (tens === 2 ? "にじゅう" : "さんじゅう") + (ones > 0 ? numReadings[ones] : "")
      romaji = (tens === 2 ? "nijuu" : "sanjuu") + (ones > 0 ? romajiNums[ones] : "")
    }
  } else {
    reading = numReadings[day] || ""
    romaji = romajiNums[day] || ""
  }

  const alternates = alternateDayReadings[day]
  return {
    reading: reading + "にち",
    romaji: romaji + "nichi",
    ...(alternates ? { altReadings: [...alternates.altReadings], altRomaji: [...alternates.altRomaji] } : {}),
  }
}

export const daysOfMonth: Record<number, DayData> = new Proxy({}, {
  get: (_, prop) => {
    const day = typeof prop === 'string' ? parseInt(prop, 10) : Number(prop)
    if (isNaN(day) || day < 1 || day > 31) return undefined
    return getDayData(day)
  }
})

const irregularMonths: Record<number, { reading: string, romaji: string }> = {
  4: { reading: "しがつ", romaji: "shigatsu" },
  7: { reading: "しちがつ", romaji: "shichigatsu" },
  9: { reading: "くがつ", romaji: "kugatsu" },
}

function getMonthData(month: number) {
  if (irregularMonths[month]) return { ...irregularMonths[month], kanji: ["", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二"][month] + "月" }

  const numReadings = ["", "いち", "に", "さん", "よん", "ご", "ろく", "しち", "はち", "きゅう", "じゅう", "じゅういち", "じゅうに"]
  const romajiNums = ["", "ichi", "ni", "san", "yon", "go", "roku", "shichi", "hachi", "kyuu", "juu", "juuichi", "juuni"]
  const kanjiNums = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二"]

  return {
    reading: numReadings[month] + "がつ",
    romaji: romajiNums[month] + "gatsu",
    kanji: kanjiNums[month] + "月"
  }
}

export const months: Record<number, { reading: string; romaji: string; kanji: string }> = new Proxy({}, {
  get: (_, prop) => {
    const month = typeof prop === 'string' ? parseInt(prop, 10) : Number(prop)
    if (isNaN(month) || month < 1 || month > 12) return undefined
    return getMonthData(month)
  }
})

import type { TranslationKey } from "@/lib/i18n/translations"

export const daysOfWeek: Record<number, { reading: string; romaji: string; kanji: string; labelKey: TranslationKey }> = {
  0: { reading: "にちようび", romaji: "nichiyoubi", kanji: "日曜日", labelKey: "day.sunday" },
  1: { reading: "げつようび", romaji: "getsuyoubi", kanji: "月曜日", labelKey: "day.monday" },
  2: { reading: "かようび", romaji: "kayoubi", kanji: "火曜日", labelKey: "day.tuesday" },
  3: { reading: "すいようび", romaji: "suiyoubi", kanji: "水曜日", labelKey: "day.wednesday" },
  4: { reading: "もくようび", romaji: "mokuyoubi", kanji: "木曜日", labelKey: "day.thursday" },
  5: { reading: "きんようび", romaji: "kinyoubi", kanji: "金曜日", labelKey: "day.friday" },
  6: { reading: "どようび", romaji: "doyoubi", kanji: "土曜日", labelKey: "day.saturday" },
}

export type DateMode = "months" | "full" | "week_days"

export interface DateQuestion {
  display: string
  displayName: string
  displayNumber: string
  answer: string
  romaji: string
  altAnswers?: string[]
  altRomaji?: string[]
  kanji?: string
}

const MONTH_KEYS: readonly TranslationKey[] = [
  "month.january", "month.february", "month.march", "month.april",
  "month.may", "month.june", "month.july", "month.august",
  "month.september", "month.october", "month.november", "month.december",
]

const ENGLISH_MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const

function getLocalizedMonthName(month: number, t?: (key: TranslationKey) => string): string {
  const monthIndex = month - 1
  if (t) {
    const key = MONTH_KEYS[monthIndex]
    if (key) return t(key)
  }
  return ENGLISH_MONTH_NAMES[monthIndex] ?? `${month}`
}

export function generateMonthQuestion(t?: (key: TranslationKey) => string, random: () => number = Math.random): DateQuestion {
  const month = Math.floor(random() * 12) + 1
  const monthData = months[month]
  if (!monthData) {
    throw new Error(`Invalid month generated: ${month}`)
  }

  const display = getLocalizedMonthName(month, t)

  return {
    display,
    displayName: display,
    displayNumber: `${month}`,
    answer: monthData.reading,
    romaji: monthData.romaji,
    kanji: monthData.kanji,
  }
}


// Conservatively caps February at 28 (never generates the leap-year-only
// 29th) since this question type has no year context to make Feb 29
// well-defined.
const daysInMonth = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

export function generateFullDateQuestion(t?: (key: TranslationKey) => string, random?: () => number): DateQuestion
export function generateFullDateQuestion(random: () => number): DateQuestion
export function generateFullDateQuestion(
  tOrRandom?: ((key: TranslationKey) => string) | (() => number),
  randomArg: () => number = Math.random
): DateQuestion {
  let t: ((key: TranslationKey) => string) | undefined
  let random: () => number = randomArg
  if (typeof tOrRandom === "function") {
    if (tOrRandom.length === 0 && randomArg === Math.random) {
      random = tOrRandom as () => number
    } else {
      t = tOrRandom as (key: TranslationKey) => string
    }
  }

  const month = Math.floor(random() * 12) + 1
  const day = Math.floor(random() * daysInMonth[month - 1]!) + 1
  const monthData = months[month]
  const dayData = daysOfMonth[day]
  if (!monthData || !dayData) {
    throw new Error(`Invalid date generated: ${month}/${day}`)
  }

  const monthName = getLocalizedMonthName(month, t)
  const formatPattern = t ? t("fullDateFormat") : "{month} {day}"
  const display = formatPattern.includes("{month}") && formatPattern.includes("{day}")
    ? formatPattern
        .replace("{month}", formatPattern.startsWith("{month}") ? monthName : monthName.toLowerCase())
        .replace("{day}", String(day))
    : `${monthName} ${day}`

  return {
    display,
    displayName: display,
    displayNumber: `${month}/${day}`,
    answer: `${monthData.reading}${dayData.reading}`,
    romaji: `${monthData.romaji} ${dayData.romaji}`,
    ...(dayData.altReadings?.length ? {
      altAnswers: dayData.altReadings.map(reading => `${monthData.reading}${reading}`),
    } : {}),
    ...(dayData.altRomaji?.length ? {
      altRomaji: dayData.altRomaji.map(romaji => `${monthData.romaji} ${romaji}`),
    } : {}),
    kanji: `${monthData.kanji}${dayToKanji(day)}日`,
  }
}


export function generateWeekDayQuestion(t?: (key: TranslationKey) => string, random: () => number = Math.random): DateQuestion {
  const dayIndex = Math.floor(random() * 7)
  const dayData = daysOfWeek[dayIndex]

  if (!dayData) {
    throw new Error(`Invalid week day generated: ${dayIndex}`)
  }

  return {
    display: t ? t(dayData.labelKey) : dayData.romaji,
    displayName: t ? t(dayData.labelKey) : dayData.romaji,
    displayNumber: `${dayIndex + 1}`,
    answer: dayData.reading,
    romaji: dayData.romaji,
    kanji: dayData.kanji,
  }
}


export function generateWeekDaysQuestion(t?: (key: TranslationKey) => string, random: () => number = Math.random): DateQuestion {
  return generateWeekDayQuestion(t, random)
}

export function generateDateQuestion(mode: DateMode, t?: (key: TranslationKey) => string, random: () => number = Math.random): DateQuestion {
  switch (mode) {
    case "months":
      return generateMonthQuestion(t, random)
    case "full":
      return generateFullDateQuestion(t, random)
    case "week_days":
      return generateWeekDaysQuestion(t, random)
  }
}
