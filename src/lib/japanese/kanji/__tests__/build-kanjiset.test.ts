import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import {
    deriveMeaningEn,
    deriveReading,
    resolveJlptLevel,
    type ReaderKanjiTuple,
} from "../../../../../scripts/build-kanjiset"

describe("offline KANJIDIC2 kanjiset builder", () => {
    test("derives clean primary English meanings without affix or counter prefixes when alternatives exist", () => {
        expect(deriveMeaningEn(["co-", "cooperation"])).toBe("cooperation")
        expect(deriveMeaningEn(["un-", "not yet"])).toBe("not yet")
        expect(deriveMeaningEn(["person"])).toBe("person")
        expect(deriveMeaningEn(["head", "counter for large animals"])).toBe("head")
        expect(deriveMeaningEn(["-times", "round", "game"])).toBe("round")
        expect(deriveMeaningEn(["counter for bows", "stretch"])).toBe("stretch")
        expect(deriveMeaningEn(["counter for articles"])).toBe("counter for articles")
    })

    test("derives single clean hiragana readings from kunyomi or hiragana-converted onyomi", () => {
        expect(deriveReading(["ジン", "ニン"], ["ひと", "-り"])).toBe("ひと")
        expect(deriveReading(["イン"], ["の.む", "-の.み"])).toBe("のむ")
        expect(deriveReading(["イチ"], ["ひと-", "ひと.つ"])).toBe("ひとつ")
        expect(deriveReading(["エキ"], [])).toBe("えき")
        expect(deriveReading(["デン"], [])).toBe("でん")
    })

    test("assigns authoritative 5-level JLPT tags using KANJIDIC2 levels and checked-in N3 list", () => {
        const n3Set = new Set(["愛", "政"])
        expect(resolveJlptLevel("日", "N5", n3Set)).toBe("jlpt-n5")
        expect(resolveJlptLevel("頭", "N4", n3Set)).toBe("jlpt-n4")
        expect(resolveJlptLevel("愛", "N2", n3Set)).toBe("jlpt-n3")
        expect(resolveJlptLevel("亜", "N2", n3Set)).toBe("jlpt-n2")
        expect(resolveJlptLevel("壱", "N1", n3Set)).toBe("jlpt-n1")
        expect(resolveJlptLevel("挨", "", n3Set)).toBe("jlpt-n1")
    })

    test("rebuilds and splits datasets completely offline with zero network calls", async () => {
        const directory = await mkdtemp(path.join(tmpdir(), "kanji-offline-build-"))
        const fixtureKanji: ReaderKanjiTuple[] = [
            ["人", ["person"], ["ジン", "ニン"], ["ひと", "-り"], 2, 1, "N5"],
            ["駅", ["station"], ["エキ"], [], 14, 3, "N5"],
            ["頭", ["head", "counter for large animals"], ["トウ"], ["あたま"], 16, 2, "N4"],
            ["愛", ["love", "affection"], ["アイ"], ["いと.しい"], 13, 4, "N2"],
            ["永", ["eternity"], ["エイ"], ["なが.い"], 5, 5, "N2"],
            ["挨", ["approach"], ["アイ"], ["ひら.く"], 10, 8, ""],
        ]
        const fixtureN3 = ["愛"]
        const fixtureGlosses = {
            人: "persona",
            駅: "estación",
            頭: "cabeza",
        }

        try {
            await Promise.all([
                mkdir(path.join(directory, "data"), { recursive: true }),
                mkdir(path.join(directory, "public", "reader", "data"), { recursive: true }),
            ])
            const guard = path.join(directory, "no-network.ts")
            await Promise.all([
                writeFile(
                    path.join(directory, "public", "reader", "data", "kanji.json"),
                    JSON.stringify(fixtureKanji),
                ),
                writeFile(path.join(directory, "data", "kanji-jlpt-n3.json"), JSON.stringify(fixtureN3)),
                writeFile(path.join(directory, "data", "kanji-glosses-es.json"), JSON.stringify(fixtureGlosses)),
                writeFile(
                    guard,
                    'globalThis.fetch = () => { throw new Error("External requests are forbidden in offline build") }\n',
                ),
            ])

            const builder = path.resolve(import.meta.dir, "../../../../../scripts/build-kanjiset.ts")
            const splitter = path.resolve(import.meta.dir, "../../../../../scripts/split-kanjiset.ts")

            const buildChild = Bun.spawn([process.execPath, "--preload", guard, builder], {
                cwd: directory,
                stdout: "pipe",
                stderr: "pipe",
            })
            const [buildExit, _buildOut, buildErr] = await Promise.all([
                buildChild.exited,
                new Response(buildChild.stdout).text(),
                new Response(buildChild.stderr).text(),
            ])
            expect(buildErr).toBe("")
            expect(buildExit).toBe(0)

            const rebuilt = JSON.parse(await readFile(path.join(directory, "data", "kanjiset-v1.json"), "utf8"))
            expect(rebuilt).toEqual([
                { char: "人", meaning_en: "person", meaning_es: "persona", reading: "ひと", jlpt: "jlpt-n5" },
                { char: "駅", meaning_en: "station", meaning_es: "estación", reading: "えき", jlpt: "jlpt-n5" },
                { char: "頭", meaning_en: "head", meaning_es: "cabeza", reading: "あたま", jlpt: "jlpt-n4" },
                { char: "愛", meaning_en: "love", reading: "いとしい", jlpt: "jlpt-n3" },
                { char: "永", meaning_en: "eternity", reading: "ながい", jlpt: "jlpt-n2" },
                { char: "挨", meaning_en: "approach", reading: "ひらく", jlpt: "jlpt-n1" },
            ])

            const splitChild = Bun.spawn([process.execPath, "--preload", guard, splitter], {
                cwd: directory,
                stdout: "pipe",
                stderr: "pipe",
            })
            const [splitExit, _splitOut, splitErr] = await Promise.all([
                splitChild.exited,
                new Response(splitChild.stdout).text(),
                new Response(splitChild.stderr).text(),
            ])
            expect(splitErr).toBe("")
            expect(splitExit).toBe(0)

            const n5 = JSON.parse(await readFile(path.join(directory, "public", "kanji-n5.json"), "utf8"))
            const n3 = JSON.parse(await readFile(path.join(directory, "public", "kanji-n3.json"), "utf8"))
            const n1 = JSON.parse(await readFile(path.join(directory, "public", "kanji-n1.json"), "utf8"))
            expect(n5.map((e: { char: string }) => e.char)).toEqual(["人", "駅"])
            expect(n3.map((e: { char: string }) => e.char)).toEqual(["愛"])
            expect(n1.map((e: { char: string }) => e.char)).toEqual(["挨"])
        } finally {
            await rm(directory, { recursive: true, force: true })
        }
    })
})
