import { beforeAll, describe, expect, test } from "bun:test"
import { convertKanaToRomaji, kanaToRomaji } from "../romaji"
import { getKanaRomajiMap } from "../../shared/kana-dictionary-loader"
import { buildKanaRomajiTables, convertKanaWithTables, hasRomajiWithTables } from "../../shared/romaji"

beforeAll(() => getKanaRomajiMap())
describe("kana conversion contract", () => {
    test("a missing synchronous dictionary retains empty output without initializing data", () => {
        const map = {}
        expect(convertKanaToRomaji("あっきゃー", map)).toBe("")
        expect(map).toEqual({})
    })
    test("custom maps support isolated conversion and reflect in-place mutations without stale caching", () => {
        const customMap: Record<string, string> = { "あ": "a", "か": "ka", "きゃ": "kya" }
        expect(convertKanaToRomaji("あっきゃー", customMap)).toBe("akkyā")
        customMap["きゃ"] = "kja"
        expect(convertKanaToRomaji("あっきゃー", customMap)).toBe("akkjā")
    })
    test("compiled tables convert kana and detect derivable romaji consistently", () => {
        const tables = buildKanaRomajiTables({ "あ": "a", "か": "ka", "きゃ": "kya", "カ": "ka" })
        expect(convertKanaWithTables("あっきゃー", tables)).toBe("akkyā")
        expect(hasRomajiWithTables("あ", tables)).toBe(true)
        expect(hasRomajiWithTables("きゃ", tables)).toBe(true)
        expect(hasRomajiWithTables("っー?", tables)).toBe(false)
        expect(hasRomajiWithTables("", tables)).toBe(false)
    })
    test.each([
        ["きゃ", "kya"], ["キャ", "kya"], ["がっこう", "gakkō"],
        ["カップ", "kappu"], ["コーヒー", "kōhī"], ["おう", "ō"],
        ["ああいい", "āī"], ["あーー", "ā"], ["", ""], ["?", ""],
        ["っ", ""], ["ー", ""], ["あ?い", "ai"],
    ])("converts %s without changing established spelling", (kana, expected) => {
        expect(kanaToRomaji(kana)).toBe(expected)
    })
})
