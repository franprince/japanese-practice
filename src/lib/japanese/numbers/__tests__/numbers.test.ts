import { describe, expect, it } from "bun:test"
import { arabicToJapanese, arabicToReading, japaneseToArabic } from "../numbers"

describe("arabicToReading", () => {
    it.each([
        [0, "ぜろ", "zero"],
        [1, "いち", "ichi"],
        [10, "じゅう", "juu"],
        [42, "よんじゅうに", "yonjuu ni"],
        [100, "ひゃく", "hyaku"],
        [300, "さんびゃく", "sanbyaku"],
        [600, "ろっぴゃく", "roppyaku"],
        [800, "はっぴゃく", "happyaku"],
        [1000, "せん", "sen"],
        [3000, "さんぜん", "sanzen"],
        [8000, "はっせん", "hassen"],
        [10000, "いちまん", "ichiman"],
        [3680, "さんぜんろっぴゃくはちじゅう", "sanzen roppyaku hachijuu"],
        [18300, "いちまんはっせんさんびゃく", "ichiman hassen sanbyaku"],
        [23456, "にまんさんぜんよんひゃくごじゅうろく", "niman sanzen yonhyaku gojuu roku"],
    ])("formats %i as kana=%s and romaji=%s", (input, expectedKana, expectedRomaji) => {
        expect(arabicToReading(input)).toEqual({ kana: expectedKana, romaji: expectedRomaji })
    })

    it("returns empty strings for negative or non-finite values", () => {
        expect(arabicToReading(-1)).toEqual({ kana: "", romaji: "" })
        expect(arabicToReading(Number.NaN)).toEqual({ kana: "", romaji: "" })
    })
})

describe("japaneseToArabic", () => {
    it("round-trips every generated practice numeral", () => {
        for (let value = 1; value <= 99999; value++) {
            expect(japaneseToArabic(arabicToJapanese(value))).toBe(value)
        }
    })

    it.each([
        ["〇", 0], ["零", 0], ["十", 10], ["一十", 10],
        ["百", 100], ["一百", 100], ["千", 1000], ["一千", 1000],
        ["万", 10000], ["一万", 10000], ["二万三千四百五十六", 23456],
        ["一万一千一百一十一", 11111], ["一万三", 10003], ["十万", 100000],
    ])("accepts valid unit notation %s", (input, expected) => {
        expect(japaneseToArabic(input)).toBe(expected)
    })

    it.each([
        "", "一二", "九一", "十十", "百百", "十百", "百千", "千十百",
        "二千一千", "万万", "一万一万", "〇十", "零百", "一〇", "零一",
        "一万〇一", "一百二三", "abc", "一a", "一 二", "-一",
    ])("rejects malformed or unknown notation %s", input => {
        expect(japaneseToArabic(input)).toBe(-1)
    })
})
