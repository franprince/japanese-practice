import { afterEach, describe, expect, spyOn, test } from "bun:test"
import { FILTERED_WORD_CACHE_MAX, getRandomWord, handleWordsetUpdate } from "../selection"
import { wordsetAcquisition } from "../../wordsets"
import { COMPACT_WORDSET_V2_FORMAT, decodeCompactWordset } from "../../wordsets/build"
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

        // Select first playable hiragana word ("あ"); "ー" must still be excluded by sanitization.
        const picked = await getRandomWord("hiragana", filter, "en")
        expect(picked).not.toBeNull()
        expect(picked!.kana).toBe("あ")

        // bothForms must remain an unevaluated lazy getter in hiragana mode
        expect(Object.getOwnPropertyDescriptor(decoded, "bothForms")?.get).toBeTypeOf("function")

        // Romaji must remain unevaluated for all unselected words (and even the selected word until read)
        for (const w of decoded.hiraganaWords) {
            if (w.kana === "ー") continue
            expect(Object.getOwnPropertyDescriptor(w, "romaji")?.get).toBeTypeOf("function")
        }
        for (const w of decoded.katakanaWords) {
            expect(Object.getOwnPropertyDescriptor(w, "romaji")?.get).toBeTypeOf("function")
        }

        // Reading romaji on the selected word derives only that word
        expect(picked!.romaji).toBe("a")
        expect(Object.getOwnPropertyDescriptor(picked!, "romaji")?.get).toBeUndefined()
        expect(Object.getOwnPropertyDescriptor(decoded.hiraganaWords[2]!, "romaji")?.get).toBeTypeOf("function")
        expect(Object.getOwnPropertyDescriptor(decoded.hiraganaWords[3]!, "romaji")?.get).toBeTypeOf("function")

        // Switching to mixed ("both") mode evaluates and memoizes bothForms once
        random.mockReturnValue(0.99)
        const mixed = await getRandomWord("both", { selectedGroups: ["h1", "k1"], minLength: 1, maxLength: 1 }, "en")
        expect(mixed).not.toBeNull()
        expect(Object.getOwnPropertyDescriptor(decoded, "bothForms")?.get).toBeUndefined()
        expect(decoded.bothForms).toHaveLength(2)
    })
})
