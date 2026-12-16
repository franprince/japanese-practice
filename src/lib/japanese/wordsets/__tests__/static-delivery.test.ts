import { describe, expect, test, mock, spyOn } from "bun:test"
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { createHash } from "node:crypto"
import { publishWordsets } from "../../../../../scripts/publish-wordsets"
import { fixtureChecksum, fixtureManifest } from "@/test/wordset-fixture"
import { WordsetAcquisition } from "../acquisition"
import type { WordsetFetch } from "../contracts"
import { WordsetError } from "../errors"
import { downloadWordset, fetchWordsetMetadata } from "../transport"
import { validateManifest } from "../manifest"
import { encodeCompactWordset, COMPACT_WORDSET_FORMAT } from "../compact"
import { validateWordset } from "../validation"

const data = { version: 1, hiraganaWords: [], katakanaWords: [] }
const json = (value: unknown) => new Response(JSON.stringify(value))

describe("static wordset contract", () => {
  test("rejects malformed manifests and unsafe or mismatched asset paths", () => {
    const valid = fixtureManifest(data)
    expect(validateManifest(valid)).toBe(valid)
    for (const value of [null, [], {}, { ...valid, schemaVersion: 2 }, { ...valid, datasets: { en: valid.datasets.en } }]) {
      expect(() => validateManifest(value)).toThrow()
    }
    for (const patch of [
      { language: "ja" }, { version: 0 }, { version: 1.5 }, { bytes: -1 }, { bytes: "12" },
      { checksum: "bad" }, { url: "https://evil.example/asset.json" },
      { url: "/wordsets/../asset.json" }, { url: `/wordsets/es-${valid.datasets.en.checksum}.json` },
    ]) {
      expect(() => validateManifest({ ...valid, datasets: { ...valid.datasets, en: { ...valid.datasets.en, ...patch } } })).toThrow()
    }
  })
  test.each([
    ["http", () => new Response(null, { status: 404 })],
    ["http", () => new Response(null, { status: 304 })],
    ["parse", () => new Response("{")],
    ["validation", () => json({ error: "bad" })],
  ] as const)("classifies manifest %s failures", async (kind, response) => {
    await expect(fetchWordsetMetadata(async () => response(), "en")).rejects.toMatchObject({ kind })
  })
  test("manifest transport failure and explicit cancellation remain distinguishable", async () => {
    await expect(fetchWordsetMetadata(async () => { throw new Error("offline") }, "en")).rejects.toMatchObject({ kind: "network" })
    const controller = new AbortController()
    controller.abort()
    const fetcher = mock<WordsetFetch>(async () => json(fixtureManifest(data)))
    await expect(fetchWordsetMetadata(fetcher, "en", controller.signal)).rejects.toMatchObject({ name: "AbortError" })
    expect(fetcher).not.toHaveBeenCalled()
  })
  test.each(["hash", "version", "parse", "shape", "missing"])("rejects %s asset failures before persistence", async kind => {
    const manifest = fixtureManifest(data)
    let body = JSON.stringify(data)
    if (kind === "hash") { body = JSON.stringify(data) + " "; manifest.datasets.en.bytes++ }
    if (kind === "version") manifest.datasets.en.version = 2
    if (kind === "parse" || kind === "shape") {
      body = kind === "parse" ? "{" : "{}"
      const checksum = createHash("sha256").update(body).digest("hex")
      manifest.datasets.en.bytes = Buffer.byteLength(body)
      manifest.datasets.en.checksum = checksum
      manifest.datasets.en.url = `/wordsets/en-${checksum}.json`
    }
    const write = mock(async () => {})
    const service = new WordsetAcquisition({
      storage: { read: async () => null, write, remove: async () => {} },
      mobile: () => true, confirmation: () => {},
      fetch: async input => String(input).endsWith("manifest.json") ? json(manifest)
        : kind === "missing" ? new Response(null, { status: 404 }) : new Response(body),
    })
    await expect(service.acquire("en", { consent: true })).rejects.toMatchObject({ kind: kind === "parse" ? "parse" : kind === "missing" ? "http" : "validation" })
    expect(write).not.toHaveBeenCalled()
  })
  test("unchanged desktop cache uses metadata only; changed bytes at the same version download a new URL", async () => {
    const cached = { ...data, assetChecksum: fixtureChecksum(data) }
    let entry = cached
    let next = data
    const requests: string[] = []
    const service = new WordsetAcquisition({
      storage: { read: async () => entry, write: async (_lang, value) => { entry = value as typeof cached }, remove: async () => {} },
      mobile: () => false, confirmation: () => {},
      fetch: async (input, options) => {
        requests.push(String(input))
        if (String(input).endsWith("manifest.json")) return json(fixtureManifest(next))
        expect(options?.cache).toBe("default")
        return json(next)
      },
    })
    expect(await service.acquire("ja")).toEqual(cached)
    await service.revalidate("en", cached)
    expect(requests.every(url => url.endsWith("manifest.json"))).toBe(true)
    next = { ...data, katakanaWords: [], extra: "changed without version bump" } as typeof data
    await service.revalidate("en", cached)
    expect(requests.at(-1)).toBe(fixtureManifest(next).datasets.en.url)
    expect(entry.assetChecksum).toBe(fixtureChecksum(next))
    expect(entry.version).toBe(1)
  })
  test("downloads both languages from their own manifest entries", async () => {
    for (const language of ["en", "es"] as const) {
      const manifest = fixtureManifest(data)
      const requested: string[] = []
      const result = await downloadWordset(async input => {
        requested.push(String(input))
        return String(input).endsWith("manifest.json") ? json(manifest) : json(data)
      }, language)
      expect(requested).toEqual(["/wordsets/manifest.json", manifest.datasets[language].url])
      expect(result).toEqual({ ...data, assetChecksum: fixtureChecksum(data) })
    }
  })
})

describe("compact wordset codec", () => {
  test("round-trips hiragana, katakana, bothForms, optional fields, and type overrides losslessly", () => {
    const sample = {
      version: 3,
      hiraganaWords: [
        { kana: "あ", romaji: "a", type: "hiragana" as const, groups: ["h1"] },
        { kana: "みず", romaji: "mizu", type: "hiragana" as const, groups: ["h1", "h2"], meaning: "water", kanji: "水" },
        { kana: "ねこ", romaji: "neko", type: "hiragana" as const, groups: ["h2"], meaning: "cat" },
        { kana: "いぬ", romaji: "inu", type: "hiragana" as const, groups: ["h1"], kanji: "犬" },
      ],
      katakanaWords: [
        { kana: "ア", romaji: "a", type: "katakana" as const, groups: ["k1"] },
      ],
      bothForms: [
        { kana: "ネコ", romaji: "neko", type: "katakana" as const, groups: ["k1"], meaning: "cat" },
        { kana: "ひら", romaji: "hira", type: "hiragana" as const, groups: ["h1"] },
      ],
    }
    const encoded = encodeCompactWordset(sample)
    expect(encoded.format).toBe(COMPACT_WORDSET_FORMAT)
    expect(validateWordset(encoded)).toEqual(sample)
  })

  test.each([
    ["out-of-bounds group index", { format: COMPACT_WORDSET_FORMAT, version: 1, groupTable: ["h1"], hiraganaWords: [["あ", "a", [1]]], katakanaWords: [] }],
    ["invalid tuple arity", { format: COMPACT_WORDSET_FORMAT, version: 1, groupTable: ["h1"], hiraganaWords: [["あ", "a"]], katakanaWords: [] }],
    ["invalid type override flag", { format: COMPACT_WORDSET_FORMAT, version: 1, groupTable: ["h1"], hiraganaWords: [["あ", "a", [0], null, null, 2]], katakanaWords: [] }],
    ["invalid group table entry", { format: COMPACT_WORDSET_FORMAT, version: 1, groupTable: [123], hiraganaWords: [], katakanaWords: [] }],
    ["empty kana", { format: COMPACT_WORDSET_FORMAT, version: 1, groupTable: ["h1"], hiraganaWords: [["", "a", [0]]], katakanaWords: [] }],
    ["whitespace kana", { format: COMPACT_WORDSET_FORMAT, version: 1, groupTable: ["h1"], hiraganaWords: [["   ", "a", [0]]], katakanaWords: [] }],
    ["empty romaji for normal kana", { format: COMPACT_WORDSET_FORMAT, version: 1, groupTable: ["h1"], hiraganaWords: [["あ", "", []]], katakanaWords: [] }],
    ["empty romaji for special kana with non-empty groups", { format: COMPACT_WORDSET_FORMAT, version: 1, groupTable: ["h1"], hiraganaWords: [["ー", "", [0]]], katakanaWords: [] }],
    ["whitespace romaji for special kana", { format: COMPACT_WORDSET_FORMAT, version: 1, groupTable: [], hiraganaWords: [["ー", " ", []]], katakanaWords: [] }],
    ["non-string meaning", { format: COMPACT_WORDSET_FORMAT, version: 1, groupTable: ["h1"], hiraganaWords: [["あ", "a", [0], 123]], katakanaWords: [] }],
    ["non-string kanji", { format: COMPACT_WORDSET_FORMAT, version: 1, groupTable: ["h1"], hiraganaWords: [["あ", "a", [0], null, 123]], katakanaWords: [] }],
    ["invalid version zero", { format: COMPACT_WORDSET_FORMAT, version: 0, groupTable: [], hiraganaWords: [], katakanaWords: [] }],
    ["invalid version float", { format: COMPACT_WORDSET_FORMAT, version: 1.5, groupTable: [], hiraganaWords: [], katakanaWords: [] }],
    ["invalid bothForms", { format: COMPACT_WORDSET_FORMAT, version: 1, groupTable: [], hiraganaWords: [], katakanaWords: [], bothForms: false }],
  ])("rejects compact payload with %s", (_label, malformed) => {
    try {
      validateWordset(malformed)
      throw new Error("Expected validateWordset to throw")
    } catch (error) {
      expect(error).toBeInstanceOf(WordsetError)
      expect((error as WordsetError).kind).toBe("validation")
    }
  })

  test("accepts empty romaji in compact payloads only for single special kana with empty groups", () => {
    const specialKana = ["ゝ", "ゞ", "ゐ", "ゑ", "ヽ", "ヾ", "ヰ", "ヱ", "ー"]
    const compact = {
      format: COMPACT_WORDSET_FORMAT,
      version: 1,
      groupTable: [],
      hiraganaWords: specialKana.map(kana => [kana, "", []]),
      katakanaWords: [],
    }
    const decoded = validateWordset(compact)
    expect(decoded.hiraganaWords).toEqual(
      specialKana.map(kana => ({ kana, romaji: "", type: "hiragana" as const, groups: [] })),
    )
  })

  test("validateWordset on a compact payload executes a single pass without re-invoking validateWordset", () => {
    const sample = {
      version: 1,
      hiraganaWords: [{ kana: "あ", romaji: "a", type: "hiragana" as const, groups: ["h1"] }],
      katakanaWords: [],
    }
    const encoded = encodeCompactWordset(sample)
    let kanaTrims = 0
    let romajiTrims = 0
    const originalTrim = String.prototype.trim
    const trimSpy = spyOn(String.prototype, "trim").mockImplementation(function (this: string) {
      if (this === "あ") kanaTrims += 1
      if (this === "a") romajiTrims += 1
      return originalTrim.call(this)
    })
    try {
      expect(validateWordset(encoded)).toEqual(sample)
      expect(kanaTrims).toBe(1)
      expect(romajiTrims).toBe(1)
    } finally {
      trimSpy.mockRestore()
    }
  })
})

describe("static artifact generation", () => {
  test("publishes deterministic compact bytes, changes URLs with content and retains prior assets", async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "wordset-publish-"))
    try {
      for (const language of ["en", "es"]) await writeFile(path.join(directory, `wordset-${language}.json`), JSON.stringify(data))
      const first = await publishWordsets(directory)
      expect(await publishWordsets(directory)).toEqual(first)
      for (const entry of Object.values(first.datasets)) {
        const bytes = await readFile(path.join(directory, entry.url.replace(/^\//, "")))
        expect(bytes.length).toBe(entry.bytes)
        expect(createHash("sha256").update(bytes).digest("hex")).toBe(entry.checksum)
        expect(validateWordset(JSON.parse(bytes.toString("utf8")))).toEqual(data)
      }
      const updated = {
        ...data,
        hiraganaWords: [{ kana: "あ", romaji: "a", type: "hiragana" as const, groups: ["h1"] }],
      }
      await writeFile(path.join(directory, "wordset-en.json"), JSON.stringify(updated))
      const next = await publishWordsets(directory)
      expect(next.datasets.en.url).not.toBe(first.datasets.en.url)
      expect(next.datasets.es).toEqual(first.datasets.es)
      expect(next.datasets.en.version).toBe(first.datasets.en.version)
      const retained = JSON.parse(await readFile(path.join(directory, first.datasets.en.url.slice(1)), "utf8"))
      expect(retained.format).toBe(COMPACT_WORDSET_FORMAT)
      expect(validateWordset(retained)).toEqual(data)
      const saved = await readFile(path.join(directory, "wordsets/manifest.json"), "utf8")
      await writeFile(path.join(directory, "wordset-es.json"), "{}")
      await expect(publishWordsets(directory)).rejects.toThrow()
      expect(await readFile(path.join(directory, "wordsets/manifest.json"), "utf8")).toBe(saved)
    } finally { await rm(directory, { recursive: true, force: true }) }
  })

  test("reads build-time sources from a separate data directory without copying unhashed sources into public", async () => {
    const workspace = await mkdtemp(path.join(tmpdir(), "wordset-split-dirs-"))
    const publicDir = path.join(workspace, "public")
    const dataDir = path.join(workspace, "data")
    try {
      await Promise.all([mkdir(publicDir), mkdir(dataDir)])
      await writeFile(path.join(dataDir, "wordset-en.json"), JSON.stringify(data))
      await writeFile(path.join(dataDir, "wordset-es.json"), JSON.stringify({ ...data, version: 2 }))
      const manifest = await publishWordsets(publicDir, dataDir)
      expect(manifest.datasets.en.version).toBe(1)
      expect(manifest.datasets.es.version).toBe(2)
      expect(await readdir(publicDir)).toEqual(["wordsets"])
      const publishedEn = JSON.parse(await readFile(path.join(publicDir, manifest.datasets.en.url.slice(1)), "utf8"))
      expect(publishedEn.format).toBe(COMPACT_WORDSET_FORMAT)
      expect(validateWordset(publishedEn)).toEqual(data)
    } finally {
      await rm(workspace, { recursive: true, force: true })
    }
  })
})
