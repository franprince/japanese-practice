import { describe, expect, test } from "bun:test"
import {
    buildFilterKey,
    clampWordsetForMobile,
    filterWordPool,
    filterWordPools,
    isMeaningBlacklisted,
    sanitizeWordSets,
    selectWordPool,
    selectWordPools,
} from "../filtering"
import { blacklist } from "../../shared/blacklist"
import { COMPACT_WORDSET_V2_FORMAT, decodeCompactWordset } from "../../wordsets/build"
import { createWordGroupMatcher } from "../../wordsets"
import kanaDictionary from "../../shared/kanaDictionary.json"
import { createSeededRandom } from "@/lib/core/random"
import type { JapaneseWord } from "@/types/japanese"

const word = (kana: string, groups = ["a"]): JapaneseWord => ({ kana, groups, type: "hiragana", romaji: "a" })
describe("candidate filtering boundaries", () => {
    test("mobile sampling caps large pools, keeps unique members, and preserves the source", () => {
        const source = Array.from({ length: 1600 }, (_, i) => word(`あ${i}`))
        const original = [...source]
        const sample = clampWordsetForMobile(source, true, createSeededRandom(3))
        expect(sample).toHaveLength(1500)
        expect(new Set(sample).size).toBe(1500)
        expect(sample.every(item => source.includes(item))).toBe(true)
        expect(source).toEqual(original)
        expect(clampWordsetForMobile(source, false)).toBe(source)
        expect(clampWordsetForMobile(sample, true)).toBe(sample)
    })
    test("mobile sampling matches Fisher-Yates deterministically without copying the full source array", () => {
        const source = Array.from({ length: 5000 }, (_, i) => word(`い${i}`))
        const reference = [...source]
        const refRandom = createSeededRandom(42)
        for (let i = 0; i < 1500; i += 1) {
            const j = i + Math.floor(refRandom() * (reference.length - i))
            const current = reference[i]!
            reference[i] = reference[j]!
            reference[j] = current
        }
        const expected = reference.slice(0, 1500)

        let indexedReads = 0
        let iteratorCalls = 0
        const trackedSource = new Proxy(source, {
            get(target, prop, receiver) {
                if (prop === Symbol.iterator) {
                    iteratorCalls += 1
                } else if (typeof prop === "string" && /^\d+$/.test(prop)) {
                    indexedReads += 1
                }
                return Reflect.get(target, prop, receiver)
            },
        })

        const sample = clampWordsetForMobile(trackedSource, true, createSeededRandom(42))
        expect(sample).toEqual(expected)
        expect(iteratorCalls).toBe(0)
        expect(indexedReads).toBe(1500)
    })
    test("cache keys preserve policy distinctions and normalize group order without mutating it", () => {
        const filter = { selectedGroups: ["b", "a"], minLength: 1, maxLength: 4 }
        const original = structuredClone(filter)
        const key = buildFilterKey("both", filter, "en", false)
        expect(buildFilterKey("both", { ...filter, selectedGroups: ["a", "b"] }, "en", false)).toBe(key)
        const keys = [key, buildFilterKey("both", filter, "en", true), buildFilterKey("both", filter, "es", false),
            buildFilterKey("hiragana", filter, "en", false), buildFilterKey("both", { ...filter, minLength: 2 }, "en", false),
            buildFilterKey("both", undefined, "en", false)]
        expect(new Set(keys).size).toBe(keys.length)
        expect(filter).toEqual(original)
    })
    test("blacklist and inclusive filters work independently without modifying datasets", () => {
        const first = word("あ")
        const second = word("あい", ["a", "b"])
        const forbidden = { ...word("あ"), meaning: "SEXUAL content" }
        const words = [first, second, word("あいう"), forbidden]
        const original = structuredClone(words)
        expect(filterWordPool(words)).toEqual([first, second, words[2]!])
        expect(filterWordPool(words, { selectedGroups: ["a", "b"], minLength: 1, maxLength: 2 })).toEqual([first, second])
        expect(filterWordPool(words, { selectedGroups: ["a"], minLength: 1, maxLength: 2 })).toEqual([first])
        expect(filterWordPool(words, { selectedGroups: [], minLength: 1, maxLength: 2 })).toEqual([])
        expect(words).toEqual(original)
    })
    test("compiled blacklist regex matches all terms case-insensitively including accented terms", () => {
        for (const term of blacklist) {
            expect(isMeaningBlacklisted(`prefix ${term} suffix`)).toBe(true)
            expect(isMeaningBlacklisted(`prefix ${term.toUpperCase()} suffix`)).toBe(true)
        }
        expect(isMeaningBlacklisted("disfunción ERÉCTIL")).toBe(true)
        expect(isMeaningBlacklisted("normal vocabulary meaning")).toBe(false)
        expect(isMeaningBlacklisted("")).toBe(false)
        expect(isMeaningBlacklisted(undefined)).toBe(false)
    })
    test("combines optional dual-form words only for mixed/custom pools", () => {
        const h = word("あ"), k = word("ア"), both = word("あア")
        const data = { version: 1, hiraganaWords: [h], katakanaWords: [k], bothForms: [both] }
        expect(selectWordPool(data, "hiragana")).toEqual([h])
        expect(selectWordPool(data, "katakana")).toEqual([k])
        expect(selectWordPool(data, "both")).toEqual([h, k, both])
        expect(selectWordPool({ ...data, bothForms: undefined }, "custom")).toEqual([h, k])
    })
    test("sanitizes wordsets without copying clean arrays and filters across source pools directly", () => {
        const cleanH = [word("あ")]
        const cleanK = [word("ア")]
        const cleanBoth = [word("あア")]
        const cleanData = { version: 1, hiraganaWords: cleanH, katakanaWords: cleanK, bothForms: cleanBoth }
        const sanitizedClean = sanitizeWordSets(cleanData)
        expect(sanitizedClean.hiraganaWords).toBe(cleanH)
        expect(sanitizedClean.katakanaWords).toBe(cleanK)
        expect(sanitizedClean.bothForms).toBe(cleanBoth)

        const dirtyH = [word("あ"), { ...word("い"), meaning: "contains SEMEN" }]
        const dirtyOriginal = structuredClone(dirtyH)
        const sanitizedDirty = sanitizeWordSets({ version: 1, hiraganaWords: dirtyH, katakanaWords: cleanK })
        expect(sanitizedDirty.hiraganaWords).toEqual([dirtyH[0]!])
        expect(dirtyH).toEqual(dirtyOriginal)

        const pools = selectWordPools(sanitizedClean, "both")
        expect(pools).toEqual([cleanH, cleanK, cleanBoth])
        expect(pools[0]).toBe(cleanH)
        expect(pools[1]).toBe(cleanK)
        expect(pools[2]).toBe(cleanBoth)
        expect(filterWordPools(pools, { selectedGroups: ["a"], minLength: 1, maxLength: 2 }, { skipBlacklist: true }))
            .toEqual([cleanH[0]!, cleanK[0]!, cleanBoth[0]!])
    })
    test("skips lazy derived bothForms in selectWordPools and filters compact-v2 words without materializing groups", () => {
        const decoded = decodeCompactWordset({
            format: COMPACT_WORDSET_V2_FORMAT,
            version: 1,
            deriveBothForms: true,
            hiraganaWords: [
                ["あい", "love"],
                ["かき", "persimmon"],
            ],
            katakanaWords: [
                ["アイ", "eye"],
                ["あイ", "mixed"],
                ["カスタム", "override", null, null, null, ["custom-override"]],
            ],
        })

        const bothPools = selectWordPools(decoded, "both")
        expect(bothPools).toEqual([decoded.hiraganaWords, decoded.katakanaWords])
        expect(Object.getOwnPropertyDescriptor(decoded, "bothForms")?.get).toBeDefined()

        const kataGroups = Object.keys(kanaDictionary.katakana)
        const pureKata = filterWordPools([decoded.katakanaWords], { selectedGroups: kataGroups, minLength: 2, maxLength: 4 })
        expect(pureKata.map(w => w.kana)).toEqual(["アイ"])
        expect(Object.getOwnPropertyDescriptor(decoded.katakanaWords[0]!, "groups")?.get).toBeDefined()
        expect(Object.getOwnPropertyDescriptor(decoded.katakanaWords[1]!, "groups")?.get).toBeDefined()

        const overrideMatch = filterWordPools([decoded.katakanaWords], { selectedGroups: ["custom-override"], minLength: 2, maxLength: 4 })
        expect(overrideMatch.map(w => w.kana)).toEqual(["カスタム"])
    })
    test("lazy group matcher agrees with materialized groups for random kana and group subsets", () => {
        const random = createSeededRandom(211)
        const pick = <T,>(items: readonly T[]) => items[Math.floor(random() * items.length)]!
        const scripts = kanaDictionary as Record<string, Record<string, { characters: Record<string, unknown> }>>
        const groupIds = Object.values(scripts).flatMap(groups => Object.keys(groups))
        const units = [...Object.values(scripts).flatMap(groups => Object.values(groups).flatMap(group => Object.keys(group.characters))), "ー", "っ", "ッ", "ゃ", "漢"]
        const kanaList = Array.from({ length: 400 }, () => Array.from({ length: 1 + Math.floor(random() * 4) }, () => pick(units)).join(""))
        const payload = {
            format: COMPACT_WORDSET_V2_FORMAT,
            version: 1,
            hiraganaWords: kanaList.map(kana => [kana, "m", null, "x"]),
            katakanaWords: [],
        }
        const decoded = decodeCompactWordset(payload)
        const materializedGroups = decodeCompactWordset(payload).hiraganaWords.map(materialized => materialized.groups)
        const subsets = [groupIds, ...Array.from({ length: 60 }, () => groupIds.filter(() => random() < 0.3 + random() * 0.6))]
        for (const selected of subsets) {
            const matches = createWordGroupMatcher(selected)
            const selectedSet = new Set(selected)
            decoded.hiraganaWords.forEach((lazyWord, index) => {
                expect(matches(lazyWord)).toBe(materializedGroups[index]!.every(group => selectedSet.has(group)))
            })
        }
        for (const lazyWord of decoded.hiraganaWords) {
            expect(Object.getOwnPropertyDescriptor(lazyWord, "groups")?.get).toBeDefined()
        }
    })
    test("lazy group matcher recognizes groups getters inherited from a shared prototype", () => {
        const decoded = decodeCompactWordset({ format: COMPACT_WORDSET_V2_FORMAT, version: 1, hiraganaWords: [["かき"]], katakanaWords: [] })
        const lazyGroups = Object.getOwnPropertyDescriptor(decoded.hiraganaWords[0]!, "groups")!
        const prototypeWord = Object.create(Object.defineProperty({}, "groups", lazyGroups)) as JapaneseWord
        prototypeWord.kana = "かき"
        const kGroup = decodeCompactWordset({ format: COMPACT_WORDSET_V2_FORMAT, version: 1, hiraganaWords: [["かき"]], katakanaWords: [] }).hiraganaWords[0]!.groups
        expect(createWordGroupMatcher(kGroup)(prototypeWord)).toBe(true)
        expect(createWordGroupMatcher(["h1"])(prototypeWord)).toBe(false)
        expect(Object.getOwnPropertyDescriptor(prototypeWord, "groups")).toBeUndefined()

        // Once materialized with a custom group list, the matcher respects the own property instead of the lazy prototype getter
        prototypeWord.groups = ["custom-only"]
        expect(createWordGroupMatcher(["custom-only"])(prototypeWord)).toBe(true)
        expect(createWordGroupMatcher(kGroup)(prototypeWord)).toBe(false)

        // Null-prototype words with explicit groups match via own groups without throwing
        const nullProtoWord = Object.assign(Object.create(null), { kana: "かき", romaji: "kaki", type: "hiragana", groups: ["h1"] }) as JapaneseWord
        expect(createWordGroupMatcher(["h1"])(nullProtoWord)).toBe(true)
        expect(createWordGroupMatcher(kGroup)(nullProtoWord)).toBe(false)
    })
})

test("excludes marks without a playable reading", () => {
    const mark = { ...word("ー", []), romaji: "" }
    const valid = word("あ")
    expect(sanitizeWordSets({ version: 1, hiraganaWords: [mark, valid], katakanaWords: [] }).hiraganaWords).toEqual([valid])
})
