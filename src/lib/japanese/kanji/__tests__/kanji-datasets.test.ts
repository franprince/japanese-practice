import { describe, expect, it } from "bun:test"
import { readFileSync } from "node:fs"
import path from "node:path"
import { buildKanjiRecords, type ReaderKanjiTuple } from "../../../../../scripts/build-kanjiset"
import { isValidKanjiEntry } from "@/lib/review-deck"
import type { KanjiEntry } from "@/types/japanese"

const ROOT = path.resolve(import.meta.dir, "../../../../..")
const LEVELS = ["n5", "n4", "n3", "n2", "n1"] as const
const HIRAGANA_READING_RE = /^[\u3041-\u3096ー]+$/

function readJson<T>(relativePath: string): T {
    return JSON.parse(readFileSync(path.join(ROOT, relativePath), "utf8")) as T
}

const readerKanji = readJson<ReaderKanjiTuple[]>("public/reader/data/kanji.json")
const joyoSet = new Set(readerKanji.map(entry => entry[0]))
const authoritativeN5Set = new Set(
    readerKanji.filter(entry => entry[6] === "N5").map(entry => entry[0]),
)

const levelDatasets = Object.fromEntries(
    LEVELS.map(level => [level, readJson<KanjiEntry[]>(`public/kanji-${level}.json`)]),
) as Record<(typeof LEVELS)[number], KanjiEntry[]>

describe("kanji level datasets integrity", () => {
    it("publishes the complete offline build with Spanish meanings for retained characters", () => {
        const glosses = readJson<Record<string, string>>("data/kanji-glosses-es.json")
        const n3 = readJson<string[]>("data/kanji-jlpt-n3.json")
        const records = buildKanjiRecords(readerKanji, n3, glosses)
        expect(records).toEqual(readJson<KanjiEntry[]>("data/kanjiset-v1.json"))
        expect(records).toHaveLength(2136)
        expect(new Set(n3).size).toBe(367)
        expect(n3).toHaveLength(367)
        const n2Source = new Set(readerKanji.filter(row => row[6] === "N2").map(row => row[0]))
        expect(n3.every(char => n2Source.has(char))).toBe(true)
        expect(records.filter(record => record.meaning_es?.trim()).length).toBeGreaterThanOrEqual(1019)
        expect(glosses).toMatchObject({ 愛: "amor", 胃: "estómago", 頭: "cabeza" })
        for (const level of LEVELS) {
            expect(levelDatasets[level]).toEqual(records.filter(record => record.jlpt === `jlpt-${level}`))
        }
    })

    it("matches exact authoritative KANJIDIC2 N5 membership in public/kanji-n5.json", () => {
        const n5Entries = levelDatasets.n5
        const n5Chars = new Set(n5Entries.map(entry => entry.char))

        expect(authoritativeN5Set.size).toBe(103)
        expect(n5Entries.length).toBe(103)
        expect(n5Chars).toEqual(authoritativeN5Set)

        for (const archaic of ["弌", "伍", "捌", "會", "强", "學"]) {
            expect(n5Chars.has(archaic)).toBe(false)
        }

        const previouslyDroppedNullN5 = [
            "安", "飲", "見", "言", "古", "出", "少", "食",
            "多", "大", "天", "電", "入", "父", "母", "毎",
        ]
        for (const char of previouslyDroppedNullN5) {
            expect(n5Chars.has(char)).toBe(true)
        }
    })

    it("contains zero non-Joyo characters and no duplicates across all five JLPT level files", () => {
        const seen = new Set<string>()

        for (const level of LEVELS) {
            const entries = levelDatasets[level]
            expect(Array.isArray(entries)).toBe(true)
            expect(entries.length).toBeGreaterThan(0)

            for (const entry of entries) {
                expect(joyoSet.has(entry.char)).toBe(true)
                expect(seen.has(entry.char)).toBe(false)
                seen.add(entry.char)
                expect(entry.jlpt).toBe(`jlpt-${level}`)
            }
        }

        expect(seen.size).toBe(joyoSet.size)
    })

    it("ensures every entry across all five level files has valid schema, pure hiragana reading, and non-empty English meaning", () => {
        for (const level of LEVELS) {
            for (const entry of levelDatasets[level]) {
                expect(isValidKanjiEntry(entry)).toBe(true)
                expect(typeof entry.meaning_en).toBe("string")
                expect(entry.meaning_en!.trim().length).toBeGreaterThan(0)
                expect(typeof entry.reading).toBe("string")
                expect(entry.reading!.trim().length).toBeGreaterThan(0)
                expect(HIRAGANA_READING_RE.test(entry.reading!)).toBe(true)
            }
        }
    })

    it("provides valid curated Spanish glosses for all 103 N5 entries and accurate core definitions", () => {
        const n5ByChar = new Map(levelDatasets.n5.map(entry => [entry.char, entry]))

        for (const entry of levelDatasets.n5) {
            expect(typeof entry.meaning_es).toBe("string")
            expect(entry.meaning_es!.trim().length).toBeGreaterThan(0)
        }

        for (const char of ["飲", "古", "少", "読", "立"]) {
            expect(n5ByChar.get(char)?.meaning_es?.trim().length).toBeGreaterThan(0)
        }

        expect(n5ByChar.get("人")).toMatchObject({
            char: "人",
            meaning_en: "person",
            meaning_es: "persona",
            jlpt: "jlpt-n5",
        })
        expect(n5ByChar.get("日")).toMatchObject({
            char: "日",
            meaning_en: "day",
            jlpt: "jlpt-n5",
        })

        const n4ByChar = new Map(levelDatasets.n4.map(entry => [entry.char, entry]))
        expect(n4ByChar.get("頭")).toMatchObject({
            char: "頭",
            meaning_en: "head",
            meaning_es: "cabeza",
            jlpt: "jlpt-n4",
        })
    })
})
