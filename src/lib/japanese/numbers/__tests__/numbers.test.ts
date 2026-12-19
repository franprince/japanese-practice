import { describe, expect, it } from "bun:test"
import { arabicToJapanese, difficultyRanges, getKanjiNumberPadKeys, getNumberReading, japaneseToArabic } from "../numbers"

describe("japaneseToArabic", () => {
    it("round-trips every generated practice numeral", () => {
        for (let value = 1; value <= 99999; value++) {
            expect(japaneseToArabic(arabicToJapanese(value))).toBe(value)
        }
    })

    it("preserves standalone zero conversion", () => {
        expect(arabicToJapanese(0)).toBe("〇")
        expect(japaneseToArabic("〇")).toBe(0)
        expect(japaneseToArabic("零")).toBe(0)
    })

    it.each([
        ["〇", 0], ["零", 0], ["十", 10],
        ["百", 100], ["千", 1000],
        ["一万", 10000], ["二万", 20000], ["九万", 90000],
        ["二万三千四百五十六", 23456],
        ["一万千百十一", 11111], ["一万三", 10003], ["十万", 100000],
    ])("accepts valid unit notation %s", (input, expected) => {
        expect(japaneseToArabic(input)).toBe(expected)
    })

    it.each([
        "", "一二", "九一", "十十", "百百", "十百", "百千", "千十百",
        "二千一千", "万", "万万", "一万一万", "一十", "一百", "一千",
        "一十一", "一万一千一百一十一", "一十万",
        "〇十", "零百", "一〇", "零一",
        "一万〇一", "一百二三", "abc", "一a", "一 二", "-一",
    ])("rejects malformed or ungrammatical notation %s", input => {
        expect(japaneseToArabic(input)).toBe(-1)
    })
})

describe("getKanjiNumberPadKeys", () => {
    it.each([
        ["easy", ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十"]],
        ["medium", ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十"]],
        ["hard", ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "百"]],
        ["expert", ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "百", "千", "万"]],
    ] as const)("returns only valid kanji keys for %s and omits 〇", (difficulty, expectedChars) => {
        const keys = getKanjiNumberPadKeys(difficulty)
        const chars = keys.map(key => key.char)
        expect(chars).toEqual([...expectedChars])
        expect(chars).not.toContain("〇")
    })
})

describe("getNumberReading", () => {
    it.each([
        [300, "さんびゃく", "sanbyaku"],
        [600, "ろっぴゃく", "roppyaku"],
        [800, "はっぴゃく", "happyaku"],
        [3000, "さんぜん", "sanzen"],
        [8000, "はっせん", "hassen"],
    ])("applies rendaku and gemination rules for %i", (num, hiragana, romaji) => {
        expect(getNumberReading(num)).toEqual({ hiragana, romaji })
    })

    it.each([
        [400, "よんひゃく", "yonhyaku"],
        [700, "ななひゃく", "nanahyaku"],
        [900, "きゅうひゃく", "kyuuhyaku"],
        [4000, "よんせん", "yonsen"],
        [6000, "ろくせん", "rokusen"],
        [7000, "ななせん", "nanasen"],
        [9000, "きゅうせん", "kyuusen"],
        [1100, "せん ひゃく", "sen hyaku"],
        [30000, "さんまん", "sanman"],
        [80000, "はちまん", "hachiman"],
    ])("keeps the regular reading for %i", (num, hiragana, romaji) => {
        expect(getNumberReading(num)).toEqual({ hiragana, romaji })
    })

    it.each([
        [0, "ぜろ", "zero"],
        [1, "いち", "ichi"],
        [4, "よん", "yon"],
        [7, "なな", "nana"],
        [9, "きゅう", "kyuu"],
        [10, "じゅう", "juu"],
        [11, "じゅう いち", "juu ichi"],
        [24, "にじゅう よん", "nijuu yon"],
        [99, "きゅうじゅう きゅう", "kyuujuu kyuu"],
        [100, "ひゃく", "hyaku"],
        [999, "きゅうひゃく きゅうじゅう きゅう", "kyuuhyaku kyuujuu kyuu"],
        [1000, "せん", "sen"],
        [9999, "きゅうせん きゅうひゃく きゅうじゅう きゅう", "kyuusen kyuuhyaku kyuujuu kyuu"],
        [10000, "いちまん", "ichiman"],
        [11000, "いちまん せん", "ichiman sen"],
        [99999, "きゅうまん きゅうせん きゅうひゃく きゅうじゅう きゅう", "kyuuman kyuusen kyuuhyaku kyuujuu kyuu"],
    ])("formats boundary and regular number %i", (num, hiragana, romaji) => {
        expect(getNumberReading(num)).toEqual({ hiragana, romaji })
    })

    it.each([
        // Easy (1-10)
        [8, "はち", "hachi"],
        // Medium (1-99)
        [56, "ごじゅう ろく", "gojuu roku"],
        // Hard (1-999)
        [305, "さんびゃく ご", "sanbyaku go"],
        [642, "ろっぴゃく よんじゅう に", "roppyaku yonjuu ni"],
        [888, "はっぴゃく はちじゅう はち", "happyaku hachijuu hachi"],
        // Expert (1-99999)
        [3300, "さんぜん さんびゃく", "sanzen sanbyaku"],
        [8600, "はっせん ろっぴゃく", "hassen roppyaku"],
        [10300, "いちまん さんびゃく", "ichiman sanbyaku"],
        [13800, "いちまん さんぜん はっぴゃく", "ichiman sanzen happyaku"],
        [18600, "いちまん はっせん ろっぴゃく", "ichiman hassen roppyaku"],
        [38600, "さんまん はっせん ろっぴゃく", "sanman hassen roppyaku"],
        [83800, "はちまん さんぜん はっぴゃく", "hachiman sanzen happyaku"],
    ])("formats compound number %i across difficulty ranges", (num, hiragana, romaji) => {
        expect(getNumberReading(num)).toEqual({ hiragana, romaji })
    })

    it("returns empty readings for out-of-range or non-integer values", () => {
        for (const invalid of [-1, 100000, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
            expect(getNumberReading(invalid)).toEqual({ hiragana: "", romaji: "" })
        }
    })

    it("produces zero phonetic reading errors across all numbers 1 to 99,999", () => {
        const forbiddenRomaji = /\b(?:san hyaku|roku hyaku|hachi hyaku|san sen|hachi sen|sanhyaku|rokuhyaku|hachihyaku|sansen|hachisen|ichi juu|ichijuu|ichi hyaku|ichihyaku|ichi sen|ichisen)\b/
        const forbiddenHiragana = /(?:さん ひゃく|ろく ひゃく|はち ひゃく|さん せん|はち せん|さんひゃく|ろくひゃく|はちひゃく|さんせん|はちせん|いち じゅう|いちじゅう|いち ひゃく|いちひゃく|いち せん|いちせん)/
        const failures: string[] = []

        for (let value = difficultyRanges.easy.min; value <= difficultyRanges.expert.max; value++) {
            const { hiragana, romaji } = getNumberReading(value)
            if (!hiragana || !romaji || forbiddenRomaji.test(romaji) || forbiddenHiragana.test(hiragana)) {
                failures.push(`${value}: ${hiragana} / ${romaji}`)
                continue
            }

            const hundredsDigit = Math.floor((value % 1000) / 100)
            const thousandsDigit = Math.floor((value % 10000) / 1000)
            if (hundredsDigit === 3 && (!romaji.includes("sanbyaku") || !hiragana.includes("さんびゃく"))) {
                failures.push(`${value} missing sanbyaku`)
            }
            if (hundredsDigit === 6 && (!romaji.includes("roppyaku") || !hiragana.includes("ろっぴゃく"))) {
                failures.push(`${value} missing roppyaku`)
            }
            if (hundredsDigit === 8 && (!romaji.includes("happyaku") || !hiragana.includes("はっぴゃく"))) {
                failures.push(`${value} missing happyaku`)
            }
            if (thousandsDigit === 3 && (!romaji.includes("sanzen") || !hiragana.includes("さんぜん"))) {
                failures.push(`${value} missing sanzen`)
            }
            if (thousandsDigit === 8 && (!romaji.includes("hassen") || !hiragana.includes("はっせん"))) {
                failures.push(`${value} missing hassen`)
            }
        }

        expect(failures).toEqual([])
    })
})

describe("getNumberReading speech text", () => {
    it.each([
        [42, "よんじゅうに"],
        [3680, "さんぜんろっぴゃくはちじゅう"],
        [18300, "いちまんはっせんさんびゃく"],
        [23456, "にまんさんぜんよんひゃくごじゅうろく"],
    ])("joins the hiragana for %i into one continuous word", (num, speech) => {
        expect(getNumberReading(num).hiragana.replace(/ /g, "")).toBe(speech)
    })

    it("applies the 300/600/800 and 3000/8000 sound changes at every position in the practice range", () => {
        const irregular: Record<string, Record<number, [string, string]>> = {
            hundreds: { 3: ["さんびゃく", "sanbyaku"], 6: ["ろっぴゃく", "roppyaku"], 8: ["はっぴゃく", "happyaku"] },
            thousands: { 3: ["さんぜん", "sanzen"], 8: ["はっせん", "hassen"] },
        }
        const forbidden = /さんひゃく|ろくひゃく|はちひゃく|さんせん|はちせん|いちじゅう|いちひゃく|いちせん/
        const failures: number[] = []
        for (let value = 1; value <= 99999; value++) {
            const { hiragana, romaji } = getNumberReading(value)
            const kana = hiragana.replace(/ /g, "")
            const hundreds = irregular.hundreds![Math.floor(value / 100) % 10]
            const thousands = irregular.thousands![Math.floor(value / 1000) % 10]
            if (
                !kana ||
                forbidden.test(kana) ||
                (hundreds && (!kana.includes(hundreds[0]) || !romaji.includes(hundreds[1]))) ||
                (thousands && (!kana.includes(thousands[0]) || !romaji.includes(thousands[1])))
            ) failures.push(value)
        }
        expect(failures).toEqual([])
    })
})
