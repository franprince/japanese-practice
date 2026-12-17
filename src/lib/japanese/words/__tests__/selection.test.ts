import { afterEach, describe, expect, spyOn, test } from "bun:test"
import { FILTERED_WORD_CACHE_MAX, getRandomWord, handleWordsetUpdate } from "../selection"
import { wordsetAcquisition } from "../../wordsets"
import { COMPACT_WORDSET_V2_FORMAT, decodeCompactWordset } from "../../wordsets/build"
import kanaDictionary from "../../shared/kanaDictionary.json"
import * as kanaDictionaryLoader from "../../shared/kana-dictionary-loader"
import type { JapaneseWord } from "@/types/japanese"
import type { WordSets } from "@/types/api"

const restores: (() => void)[] = []
afterEach(() => { restores.splice(0).reverse().forEach(restore => restore()) })
const word = (kana: string, groups: string[], extra: Partial<JapaneseWord> = {}): JapaneseWord =>
    ({ kana, romaji: "a", type: "hiragana", groups, ...extra })
function supply(data: WordSets) {
    const load = spyOn(wordsetAcquisition, "acquire").mockResolvedValue(data)
    const device = spyOn(window, "matchMedia").mockReturnValue({ matches: false } as MediaQueryList)
    const random = spyOn(Math, "random").mockReturnValue(0)
    restores.push(() => load.mockRestore(), () => device.mockRestore(), () => random.mockRestore())
    return { load, random }
}

describe("vocabulary selection contract", () => {
    test("selects the script pool and includes bothForms in mixed/custom mode", async () => {
        const hiragana = word("あ", ["pool"])
        const katakana = word("ア", ["pool"], { type: "katakana" })
        const mixed = word("あア", ["pool"])
        const data = { version: 1, hiraganaWords: [hiragana], katakanaWords: [katakana], bothForms: [mixed] }
        const original = structuredClone(data)
        const { random } = supply(data)
        const filter = { selectedGroups: ["pool"], minLength: 1, maxLength: 2 }
        expect(await getRandomWord("hiragana", filter, "en")).toBe(hiragana)
        expect(await getRandomWord("katakana", filter, "en")).toBe(katakana)
        random.mockReturnValue(0.99)
        expect(await getRandomWord("both", filter, "en")).toBe(mixed)
        expect(await getRandomWord("custom", filter, "en")).toBe(mixed)
        expect(data).toEqual(original)
    })
    test("requires every group, includes both length bounds, and excludes blacklisted meanings", async () => {
        const first = word("ああ", ["bounds"])
        const last = word("あああ", ["bounds"])
        supply({ version: 1, hiraganaWords: [word("あ", ["bounds"]), first, last,
            word("ああああ", ["bounds"]), word("ああ", ["bounds", "outside"]),
            word("ああ", ["bounds"], { meaning: "SEXUAL material" })], katakanaWords: [] })
        const filter = { selectedGroups: ["bounds"], minLength: 2, maxLength: 3 }
        expect(await getRandomWord("hiragana", filter, "en")).toBe(first)
        const random = spyOn(Math, "random").mockReturnValue(0.99)
        try { expect(await getRandomWord("hiragana", filter, "en")).toBe(last) }
        finally { random.mockRestore() }
        expect(filter).toEqual({ selectedGroups: ["bounds"], minLength: 2, maxLength: 3 })
    })
    test("empty selected groups and pools return null", async () => {
        supply({ version: 1, hiraganaWords: [word("あ", ["empty"])], katakanaWords: [] })
        expect(await getRandomWord("hiragana", { selectedGroups: [], minLength: 7, maxLength: 8 }, "es")).toBeNull()
        expect(await getRandomWord("katakana", { selectedGroups: ["empty"], minLength: 1, maxLength: 1 }, "es")).toBeNull()
    })
    test("equivalent group order and English/Japanese reuse the same cached pool", async () => {
        const original = word("あ", ["cached-a", "cached-b"])
        const { load } = supply({ version: 1, hiraganaWords: [original], katakanaWords: [] })
        const filter = { selectedGroups: ["cached-a", "cached-b"], minLength: 1, maxLength: 1 }
        expect(await getRandomWord("hiragana", filter, "en")).toBe(original)
        load.mockResolvedValue({ version: 2, hiraganaWords: [word("い", original.groups)], katakanaWords: [] })
        expect(await getRandomWord("hiragana", { ...filter, selectedGroups: [...filter.selectedGroups].reverse() }, "ja")).toBe(original)
    })
    test("cached mixed-mode hits skip pool composition", async () => {
        const original = word("あ", ["cache-hit-skip"])
        const { load } = supply({ version: 1, hiraganaWords: [original], katakanaWords: [] })
        const filter = { selectedGroups: ["cache-hit-skip"], minLength: 1, maxLength: 1 }
        expect(await getRandomWord("both", filter, "en")).toBe(original)

        let getterCalls = 0
        const instrumentedSets = {
            version: 1,
            get hiraganaWords() {
                getterCalls += 1
                return [original]
            },
            katakanaWords: [],
        }
        load.mockResolvedValue(instrumentedSets)
        expect(await getRandomWord("both", filter, "en")).toBe(original)
        expect(getterCalls).toBe(0)
    })
    test("sanitizes each loaded WordSets reference once and skips blacklist scans on subsequent misses", async () => {
        let meaningReads = 0
        const cleanWord: JapaneseWord = {
            kana: "ああ",
            romaji: "aa",
            type: "hiragana",
            groups: ["sanitize-once"],
            get meaning() {
                meaningReads += 1
                return "safe word"
            },
        }
        const blockedWord = word("ああ", ["sanitize-once"], { meaning: "explicit SEXUAL gloss" })
        const dataset: WordSets = { version: 1, hiraganaWords: [blockedWord, cleanWord], katakanaWords: [] }
        supply(dataset)

        expect(await getRandomWord("hiragana", { selectedGroups: ["sanitize-once"], minLength: 2, maxLength: 2 }, "en")).toBe(cleanWord)
        expect(meaningReads).toBe(1)

        expect(await getRandomWord("hiragana", { selectedGroups: ["sanitize-once"], minLength: 1, maxLength: 3 }, "en")).toBe(cleanWord)
        expect(meaningReads).toBe(1)
    })
    test("mixed and custom cache misses filter source pools without full-array spread copies", async () => {
        let iteratorCalls = 0
        const trackSpread = (items: JapaneseWord[]) => new Proxy(items, {
            get(target, prop, receiver) {
                if (prop === Symbol.iterator) iteratorCalls += 1
                return Reflect.get(target, prop, receiver)
            },
        })
        const h = word("あ", ["no-spread"])
        const k = word("ア", ["no-spread"], { type: "katakana" })
        const b = word("あア", ["no-spread"])
        const { random } = supply({
            version: 1,
            hiraganaWords: trackSpread([h]),
            katakanaWords: trackSpread([k]),
            bothForms: trackSpread([b]),
        })
        random.mockReturnValue(0.99)
        const filter = { selectedGroups: ["no-spread"], minLength: 1, maxLength: 2 }
        expect(await getRandomWord("both", filter, "en")).toBe(b)
        expect(await getRandomWord("custom", filter, "en")).toBe(b)
        expect(iteratorCalls).toBe(0)
    })
    test("evicts the least-recently-used filtered pool past the cache cap", async () => {
        const makeGroup = (index: number) => `lru-evict-${index}`
        const initialWords = Array.from({ length: FILTERED_WORD_CACHE_MAX + 1 }, (_, i) => word("あ", [makeGroup(i)]))
        const updatedWords = Array.from({ length: FILTERED_WORD_CACHE_MAX + 1 }, (_, i) => word("い", [makeGroup(i)]))
        const { load } = supply({ version: 1, hiraganaWords: initialWords, katakanaWords: [] })

        for (let i = 0; i < FILTERED_WORD_CACHE_MAX; i += 1) {
            const picked = await getRandomWord("hiragana", { selectedGroups: [makeGroup(i)], minLength: 1, maxLength: 1 }, "en")
            expect(picked).toBe(initialWords[i]!)
        }

        // Refresh entry 0 so entry 1 becomes the least-recently-used entry.
        expect(await getRandomWord("hiragana", { selectedGroups: [makeGroup(0)], minLength: 1, maxLength: 1 }, "en"))
            .toBe(initialWords[0]!)

        // Insert one more entry to trigger LRU eviction of entry 1.
        expect(await getRandomWord("hiragana", { selectedGroups: [makeGroup(FILTERED_WORD_CACHE_MAX)], minLength: 1, maxLength: 1 }, "en"))
            .toBe(initialWords[FILTERED_WORD_CACHE_MAX]!)

        load.mockResolvedValue({ version: 2, hiraganaWords: updatedWords, katakanaWords: [] })

        // Entry 0 was refreshed and should still hit the cache; entry 1 was evicted and should reload.
        expect(await getRandomWord("hiragana", { selectedGroups: [makeGroup(0)], minLength: 1, maxLength: 1 }, "en"))
            .toBe(initialWords[0]!)
        expect(await getRandomWord("hiragana", { selectedGroups: [makeGroup(1)], minLength: 1, maxLength: 1 }, "en"))
            .toBe(updatedWords[1]!)
    })
    test("clears cached pools for the updated language only when wordsetAcquisition emits updated", async () => {
        const enV1 = word("あ", ["update-invalidation"])
        const enV2 = word("い", ["update-invalidation"])
        const esV1 = word("う", ["update-invalidation"])
        const esV2 = word("え", ["update-invalidation"])
        const { load } = supply({ version: 1, hiraganaWords: [enV1], katakanaWords: [] })
        const filter = { selectedGroups: ["update-invalidation"], minLength: 1, maxLength: 1 }

        load.mockImplementation(async lang => (
            lang === "es"
                ? { version: 1, hiraganaWords: [esV1], katakanaWords: [] }
                : { version: 1, hiraganaWords: [enV1], katakanaWords: [] }
        ))
        expect(await getRandomWord("hiragana", filter, "en")).toBe(enV1)
        expect(await getRandomWord("hiragana", filter, "es")).toBe(esV1)

        load.mockImplementation(async lang => (
            lang === "es"
                ? { version: 2, hiraganaWords: [esV2], katakanaWords: [] }
                : { version: 2, hiraganaWords: [enV2], katakanaWords: [] }
        ))

        handleWordsetUpdate({ type: "updated", lang: "en" })

        expect(await getRandomWord("hiragana", filter, "en")).toBe(enV2)
        expect(await getRandomWord("hiragana", filter, "ja")).toBe(enV2)
        expect(await getRandomWord("hiragana", filter, "es")).toBe(esV1)
    })
    test("invalidates starter pool cache when background full-tier upgrade emits tier-upgraded", async () => {
        const starterWord = word("あ", ["starter-upgrade"])
        const fullOnlyWord = word("みず", ["starter-upgrade"])
        const { load } = supply({ version: 1, hiraganaWords: [starterWord], katakanaWords: [] })
        const filter = { selectedGroups: ["starter-upgrade"], minLength: 1, maxLength: 2 }

        expect(await getRandomWord("hiragana", filter, "en")).toBe(starterWord)

        // Simulate background full-tier upgrade completing and updating in-memory dataset.
        load.mockResolvedValue({ version: 1, hiraganaWords: [fullOnlyWord], katakanaWords: [] })
        // Without the tier-upgraded event, cached starter pool would still be served.
        expect(await getRandomWord("hiragana", filter, "en")).toBe(starterWord)

        handleWordsetUpdate({ type: "tier-upgraded", lang: "en" })
        expect(await getRandomWord("hiragana", filter, "en")).toBe(fullOnlyWord)
    })
    test("preserves original acquisition errors and legacy consent error identity", async () => {
        const { load } = supply({ version: 1, hiraganaWords: [], katakanaWords: [] })
        const offline = new Error("offline")
        load.mockRejectedValue(offline)
        await expect(getRandomWord("both")).rejects.toBe(offline)
        const consent = new Error("Wordset fetch blocked until user confirms")
        load.mockRejectedValue(consent)
        await expect(getRandomWord("both")).rejects.toBe(consent)
        expect(consent).toHaveProperty("code", "MOBILE_AUTH_REQUIRED")
    })
    test("does not invoke getCharacterGroups when selecting a word", async () => {
        const candidate = word("あ", ["no-char-groups"])
        supply({ version: 1, hiraganaWords: [candidate], katakanaWords: [] })
        const getGroups = spyOn(kanaDictionaryLoader, "getCharacterGroups")
        restores.push(() => getGroups.mockRestore())
        expect(await getRandomWord("hiragana", { selectedGroups: ["no-char-groups"], minLength: 1, maxLength: 1 }, "en")).toBe(candidate)
        expect(getGroups).not.toHaveBeenCalled()
    })
    test("regression: hiragana selection on compact-v2 with deriveBothForms does not compute bothForms or romaji for unselected words", async () => {
        const decoded = decodeCompactWordset({
            format: COMPACT_WORDSET_V2_FORMAT,
            version: 1,
            deriveBothForms: true,
            hiraganaWords: [
                ["ー", "mark"],
                ["あ", "first"],
                ["い", "second"],
                ["う", "third"],
            ],
            katakanaWords: [
                ["ア", "first"],
                ["イ", "second"],
            ],
        })
        const { random } = supply(decoded)
        const filter = { selectedGroups: ["h1"], minLength: 1, maxLength: 1 }

        // Draw the first playable word and fail if selection reads the others.
        random.mockReturnValue(0.25)
        const undrawn = decoded.hiraganaWords[2]!
        Object.defineProperty(undrawn, "romaji", {
            get() { throw new Error("Undrawn romaji should remain lazy") },
        })
        const picked = await getRandomWord("hiragana", filter, "en")
        expect(picked?.kana).toBe("あ")
        expect(picked?.romaji).toBe("a")

        // Switching to mixed ("both") mode evaluates and memoizes bothForms once
        random.mockReturnValue(0.99)
        const mixed = await getRandomWord("both", { selectedGroups: ["h1", "k1"], minLength: 1, maxLength: 1 }, "en")
        expect(mixed).not.toBeNull()
        expect(decoded.bothForms).toHaveLength(2)
  })

    test("validates drawn words lazily without inspecting undrawn words or touching inactive script pools", async () => {
        let drawnMeaningReads = 0
        let rejectedMeaningReads = 0
        let undrawnMeaningReads = 0
        let katakanaReads = 0
        let bothFormsReads = 0

        const rejected: JapaneseWord = {
            kana: "ああ",
            romaji: "aa",
            type: "hiragana",
            groups: ["lazy-validate"],
            get meaning() {
                rejectedMeaningReads += 1
                return "contains SEXUAL term"
            },
        }
        const undrawn: JapaneseWord = {
            kana: "いい",
            romaji: "ii",
            type: "hiragana",
            groups: ["lazy-validate"],
            get meaning() {
                undrawnMeaningReads += 1
                return "never drawn"
            },
        }
        const drawn: JapaneseWord = {
            kana: "うう",
            romaji: "uu",
            type: "hiragana",
            groups: ["lazy-validate"],
            get meaning() {
                drawnMeaningReads += 1
                return "clean word"
            },
        }

        const hiraganaWords = [rejected, undrawn, drawn]
        const originalOrder = [...hiraganaWords]
        const dataset: WordSets = {
            version: 1,
            hiraganaWords,
            get katakanaWords() {
                katakanaReads += 1
                return []
            },
            get bothForms() {
                bothFormsReads += 1
                return []
            },
        }
        supply(dataset)

        // Math.random() = 0 draws index 0 (rejected), swap-removes it with the last element (drawn), then draws drawn.
        expect(await getRandomWord("hiragana", { selectedGroups: ["lazy-validate"], minLength: 2, maxLength: 2 }, "en")).toBe(drawn)
        expect(rejectedMeaningReads).toBe(1)
        expect(drawnMeaningReads).toBe(1)
        expect(undrawnMeaningReads).toBe(0)
        expect(katakanaReads).toBe(0)
        expect(bothFormsReads).toBe(0)
        expect(hiraganaWords).toEqual(originalOrder)

        // Switching to a different filter on the same WordSets instance reuses memoized validation results.
        expect(await getRandomWord("hiragana", { selectedGroups: ["lazy-validate"], minLength: 1, maxLength: 3 }, "en")).toBe(drawn)
        expect(rejectedMeaningReads).toBe(1)
        expect(drawnMeaningReads).toBe(1)
        expect(undrawnMeaningReads).toBe(0)
        expect(katakanaReads).toBe(0)
        expect(bothFormsReads).toBe(0)
    })
    test("rejects blank romaji and blacklisted entries and returns null when every matching word is invalid", async () => {
        const blankRomaji = word("ー", ["all-invalid"], { romaji: "   " })
        const emptyRomaji = word("っ", ["all-invalid"], { romaji: "" })
        const blacklisted = word("あ", ["all-invalid"], { meaning: "disfunción ERÉCTIL" })
        const source = [blankRomaji, emptyRomaji, blacklisted]
        const original = [...source]
        supply({ version: 1, hiraganaWords: source, katakanaWords: [] })

        const filter = { selectedGroups: ["all-invalid"], minLength: 1, maxLength: 2 }
        expect(await getRandomWord("hiragana", filter, "en")).toBeNull()
        // Subsequent call hits the now-empty cached pool and returns null without mutating source.
        expect(await getRandomWord("hiragana", filter, "en")).toBeNull()
        expect(source).toEqual(original)
    })
    test("mobile clamping falls back to remaining filtered entries if the sampled subset is all invalid", async () => {
        const invalidWords = Array.from({ length: 1505 }, (_, i) =>
            word(`あ${i}`, ["mobile-fallback"], { romaji: "   " }))
        const validWord = word("あい", ["mobile-fallback"], { romaji: "ai", meaning: "love" })
        const source = [...invalidWords, validWord]
        const original = [...source]

        const load = spyOn(wordsetAcquisition, "acquire").mockResolvedValue({
            version: 1,
            hiraganaWords: source,
            katakanaWords: [],
        })
        const device = spyOn(window, "matchMedia").mockReturnValue({ matches: true } as MediaQueryList)
        const random = spyOn(Math, "random").mockReturnValue(0)
        restores.push(() => load.mockRestore(), () => device.mockRestore(), () => random.mockRestore())

        const filter = { selectedGroups: ["mobile-fallback"], minLength: 1, maxLength: 10 }
        expect(await getRandomWord("hiragana", filter, "en")).toBe(validWord)
        expect(source).toEqual(original)
    })
    test("regression: cold hiragana, katakana, and both selection keeps bothForms and undrawn word.groups lazy", async () => {
        const allHiraganaGroups = Object.keys(kanaDictionary.hiragana)
        const allKatakanaGroups = Object.keys(kanaDictionary.katakana)
        const allDictionaryGroups = [...allHiraganaGroups, ...allKatakanaGroups]

        const decoded = decodeCompactWordset({
            format: COMPACT_WORDSET_V2_FORMAT,
            version: 1,
            deriveBothForms: true,
            hiraganaWords: [
                ["あい", "love"],
                ["いえ", "house"],
                ["うみ", "sea"],
            ],
            katakanaWords: [
                ["アイ", "eye"],
                ["イエ", "house"],
                ["ウミ", "sea"],
            ],
        })
        const { random } = supply(decoded)
        random.mockReturnValue(0)

        const hira = await getRandomWord("hiragana", { selectedGroups: allHiraganaGroups, minLength: 2, maxLength: 2 }, "en")
        expect(hira?.kana).toBe("あい")
        expect(Object.getOwnPropertyDescriptor(decoded, "bothForms")?.get).toBeDefined()
        for (const w of decoded.hiraganaWords) {
            if (w !== hira) expect(Object.getOwnPropertyDescriptor(w, "groups")?.get).toBeDefined()
        }

        const kata = await getRandomWord("katakana", { selectedGroups: allKatakanaGroups, minLength: 2, maxLength: 2 }, "en")
        expect(kata?.kana).toBe("アイ")
        expect(Object.getOwnPropertyDescriptor(decoded, "bothForms")?.get).toBeDefined()
        for (const w of decoded.katakanaWords) {
            if (w !== kata) expect(Object.getOwnPropertyDescriptor(w, "groups")?.get).toBeDefined()
        }

        const mixed = await getRandomWord("both", { selectedGroups: allDictionaryGroups, minLength: 2, maxLength: 2 }, "en")
        expect(mixed?.kana).toBe("あい")
        expect(Object.getOwnPropertyDescriptor(decoded, "bothForms")?.get).toBeDefined()
        for (const w of [...decoded.hiraganaWords, ...decoded.katakanaWords]) {
            if (w !== mixed) expect(Object.getOwnPropertyDescriptor(w, "groups")?.get).toBeDefined()
        }

        // Direct read of bothForms still works as a lazy getter
        expect(decoded.bothForms).toHaveLength(3)
    })
    test("regression: katakana mode excludes mixed-script entries without materializing word.groups", async () => {
        const allKatakanaGroups = Object.keys(kanaDictionary.katakana)
        const decoded = decodeCompactWordset({
            format: COMPACT_WORDSET_V2_FORMAT,
            version: 1,
            deriveBothForms: true,
            hiraganaWords: [["あい", "love"]],
            katakanaWords: [
                ["あア", "mixed-1"],
                ["おトク", "mixed-2"],
                ["カタカナ", "pure"],
            ],
        })
        const { random } = supply(decoded)
        // Forces rejection probes to hit index 0 ("あア", mixed-script) and fall back to filterWordPools
        random.mockReturnValue(0)

        const picked = await getRandomWord("katakana", { selectedGroups: allKatakanaGroups, minLength: 2, maxLength: 4 }, "en")
        expect(picked?.kana).toBe("カタカナ")
        for (const w of decoded.katakanaWords) {
            expect(Object.getOwnPropertyDescriptor(w, "groups")?.get).toBeDefined()
        }
        expect(Object.getOwnPropertyDescriptor(decoded, "bothForms")?.get).toBeDefined()
    })
    test("regression: custom mode sparse filter falls back to filtered scan, caches result, and preserves lazy groups", async () => {
        const decoded = decodeCompactWordset({
            format: COMPACT_WORDSET_V2_FORMAT,
            version: 1,
            deriveBothForms: true,
            hiraganaWords: [
                ["あいう", "non-matching-1"],
                ["かきく", "non-matching-2"],
                ["さしす", "non-matching-3"],
                ["ぱぴぷ", "matching-rare"],
            ],
            katakanaWords: [["アイウ", "kata"]],
        })
        const { load, random } = supply(decoded)
        // Always probes index 0 ("あいう"), so rejection sampling misses and falls back to filterWordPools
        random.mockReturnValue(0)

        const sparseFilter = { selectedGroups: ["h15_a"], minLength: 3, maxLength: 3 }
        const first = await getRandomWord("custom", sparseFilter, "en")
        expect(first?.kana).toBe("ぱぴぷ")
        for (const w of [...decoded.hiraganaWords, ...decoded.katakanaWords]) {
            expect(Object.getOwnPropertyDescriptor(w, "groups")?.get).toBeDefined()
        }
        expect(Object.getOwnPropertyDescriptor(decoded, "bothForms")?.get).toBeDefined()

        // Subsequent draw hits the cached filtered pool without re-reading WordSets
        load.mockResolvedValue({ version: 2, hiraganaWords: [], katakanaWords: [] })
        expect(await getRandomWord("custom", sparseFilter, "en")).toBe(first)

        // Unmatched sparse filter returns null cleanly without materializing groups
        const unmatched = await getRandomWord("custom", { selectedGroups: ["h15_a"], minLength: 5, maxLength: 6 }, "en")
        expect(unmatched).toBeNull()
    })
})
