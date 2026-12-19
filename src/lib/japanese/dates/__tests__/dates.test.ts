import { describe, expect, test } from 'bun:test'
import { generateWeekDayQuestion, generateWeekDaysQuestion, generateMonthQuestion, generateFullDateQuestion, generateDateQuestion, daysOfWeek, daysOfMonth } from "../dates"
import en from "@/locales/en.json"
import es from "@/locales/es.json"
import ja from "@/locales/ja.json"
import type { TranslationKey } from "@/lib/i18n/translations"

const createFixedDateRandom = (month: number, day: number) => {
    const daysInMonth = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
    const values = [(month - 1) / 12, (day - 1) / daysInMonth[month - 1]!]
    let index = 0
    return () => values[index++] ?? 0
}

const makeTranslator = (messages: Record<string, string>) => (key: TranslationKey) => messages[key] ?? key

describe('japanese-dates', () => {
    describe('generateWeekDayQuestion', () => {
        test('returns a valid week day question', () => {
            const result = generateWeekDayQuestion()
            expect(result.display).toBeDefined()
            expect(result.answer).toBeDefined()
            expect(result.romaji).toBeDefined()


            const match = Object.values(daysOfWeek).find(d => d.romaji === result.display)
            expect(match).toBeDefined()
            expect(match?.reading).toBe(result.answer)
        })

        test('uses translation when translator provided', () => {
            const mockT = (key: string) => `Translated: ${key}`

            const result = generateWeekDayQuestion(mockT)
            expect(result.display).toContain('Translated: day.')
        })
    })

    describe('generateWeekDaysQuestion', () => {
        test('returns a day question', () => {
            const result = generateWeekDaysQuestion()
            expect(result.display).toBeDefined()

            const match = Object.values(daysOfWeek).find(d => d.romaji === result.display)
            expect(match).toBeDefined()
        })

        test('uses translation when translator provided', () => {
            const mockT = (key: string) => `Translated: ${key}`

            const result = generateWeekDaysQuestion(mockT)
            expect(result.display).toContain('Translated: day.')
        })
    })

    describe('generateMonthQuestion', () => {
        test('returns a month question with name if translator provided', () => {
            const mockT = (key: string) => `Translated: ${key}`

            const result = generateMonthQuestion(mockT)
            expect(result.display).toContain('Translated: month.')
        })

        test('returns a month question with English name if no translator', () => {
            const result = generateMonthQuestion()

            const monthNames = ["January", "February", "March", "April", "May", "June",
                "July", "August", "September", "October", "November", "December"]
            expect(monthNames).toContain(result.display)
        })
    })

    describe('generateDateQuestion', () => {
        test('week_days mode always returns a weekday question, regardless of a stray extra arg', () => {
            // generateDateQuestion no longer accepts a useNumbers flag — it must
            // always produce a real weekday question for "week_days" mode, not
            // silently switch to an unrelated day-of-month question.
            for (let i = 0; i < 20; i++) {
                const result = generateDateQuestion("week_days")
                const match = Object.values(daysOfWeek).find(d => d.romaji === result.romaji)
                expect(match).toBeDefined()
                expect(Number(result.displayNumber)).toBeGreaterThanOrEqual(1)
                expect(Number(result.displayNumber)).toBeLessThanOrEqual(7)
            }
        })

        test('full mode never generates a calendar-invalid date', () => {
            const daysInMonth = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
            for (let i = 0; i < 500; i++) {
                const result = generateDateQuestion("full")
                const [month, day] = result.displayNumber.split("/").map(Number)
                expect(month).toBeGreaterThanOrEqual(1)
                expect(month).toBeLessThanOrEqual(12)
                expect(day).toBeGreaterThanOrEqual(1)
                expect(day).toBeLessThanOrEqual(daysInMonth[month! - 1]!)
            }
        })
    })

    describe('generateFullDateQuestion', () => {
        test('formats Full Dates prompts per locale in English, Spanish, and Japanese while preserving displayNumber', () => {
            const enResult = generateFullDateQuestion(makeTranslator(en), createFixedDateRandom(1, 7))
            expect(enResult.display).toBe('January 7')
            expect(enResult.displayName).toBe('January 7')
            expect(enResult.displayNumber).toBe('1/7')

            const esResult = generateFullDateQuestion(makeTranslator(es), createFixedDateRandom(1, 7))
            expect(esResult.display).toBe('7 de enero')
            expect(esResult.displayName).toBe('7 de enero')
            expect(esResult.displayNumber).toBe('1/7')

            const jaResult = generateFullDateQuestion(makeTranslator(ja), createFixedDateRandom(1, 7))
            expect(jaResult.display).toBe('1月7日')
            expect(jaResult.displayName).toBe('1月7日')
            expect(jaResult.displayNumber).toBe('1/7')
        })

        test('generates pure kanji dates without Arabic day numerals', () => {
            const cases = [
                { month: 1, day: 1, kanji: '一月一日' },
                { month: 1, day: 7, kanji: '一月七日' },
                { month: 1, day: 10, kanji: '一月十日' },
                { month: 3, day: 15, kanji: '三月十五日' },
                { month: 4, day: 20, kanji: '四月二十日' },
                { month: 5, day: 24, kanji: '五月二十四日' },
                { month: 6, day: 30, kanji: '六月三十日' },
                { month: 12, day: 31, kanji: '十二月三十一日' },
            ]

            for (const { month, day, kanji } of cases) {
                const result = generateFullDateQuestion(makeTranslator(en), createFixedDateRandom(month, day))
                expect(result.kanji).toBe(kanji)
                expect(result.kanji).not.toMatch(/[0-9]/)
            }
        })

        test('includes standard alternate readings for days 17, 19, 27, and 29', () => {
            const cases = [
                { day: 17, altReading: 'じゅうななにち', altRomaji: 'juunananichi' },
                { day: 19, altReading: 'じゅうくにち', altRomaji: 'juukunichi' },
                { day: 27, altReading: 'にじゅうななにち', altRomaji: 'nijuunananichi' },
                { day: 29, altReading: 'にじゅうくにち', altRomaji: 'nijuukunichi' },
            ]

            for (const { day, altReading, altRomaji } of cases) {
                expect(daysOfMonth[day]?.altReadings).toContain(altReading)
                expect(daysOfMonth[day]?.altRomaji).toContain(altRomaji)

                const question = generateFullDateQuestion(makeTranslator(en), createFixedDateRandom(3, day))
                expect(question.altAnswers).toContain(`さんがつ${altReading}`)
                expect(question.altRomaji).toContain(`sangatsu ${altRomaji}`)
            }
        })
    })
})
