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
import {
  encodeCompactWordset,
  decodeCompactWordset,
  deriveWordGroups,
  COMPACT_WORDSET_FORMAT,
  COMPACT_WORDSET_V1_FORMAT,
  COMPACT_WORDSET_V2_FORMAT,
} from "../compact"
import { buildMobileWordset, MOBILE_WORDSET_CAP } from "../tier"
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
    const validWithMobile = fixtureManifest(data, { version: 1 })
    expect(validateManifest(validWithMobile)).toBe(validWithMobile)
    for (const patch of [
      { version: 0 }, { bytes: -1 }, { checksum: "bad" },
      { url: `/wordsets/en-${validWithMobile.datasets.en.mobile!.checksum}.json` },
      { url: `/wordsets/es-mobile-${validWithMobile.datasets.en.mobile!.checksum}.json` },
      { url: "https://evil.example/mobile.json" },
    ]) {
      expect(() => validateManifest({
        ...validWithMobile,
        datasets: {
          ...validWithMobile.datasets,
          en: { ...validWithMobile.datasets.en, mobile: { ...validWithMobile.datasets.en.mobile!, ...patch } },
        },
      })).toThrow()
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

  test("regression: mobile downloads only the mobile tier asset and never the full desktop asset", async () => {
    const fullData = {
      version: 1,
      hiraganaWords: [{ kana: "あいう", romaji: "aiu", type: "hiragana" as const, groups: ["h1"], meaning: "full" }],
      katakanaWords: [],
    }
    const mobileData = {
      version: 1,
      hiraganaWords: [{ kana: "あ", romaji: "a", type: "hiragana" as const, groups: ["h1"], meaning: "mobile" }],
      katakanaWords: [],
    }
    const manifest = fixtureManifest(fullData, mobileData)
    expect(manifest.datasets.en.mobile!.url).not.toBe(manifest.datasets.en.url)

    const mobileRequests: string[] = []
    const saved = new Map<string, unknown>()
    const verifiedMobileService = new WordsetAcquisition({
      storage: {
        read: async lang => saved.get(lang),
        write: async (lang, value) => { saved.set(lang, value) },
        remove: async lang => { saved.delete(lang) },
      },
      mobile: () => true,
      confirmation: () => {},
      fetch: async input => {
        const url = String(input)
        mobileRequests.push(url)
        if (url.endsWith("manifest.json")) return json(manifest)
        if (url === manifest.datasets.en.mobile!.url) return json(mobileData)
        throw new Error(`Mobile requested unexpected URL: ${url}`)
      },
    })
    const acquired = await verifiedMobileService.acquire("en", { consent: true })
    expect(acquired.hiraganaWords).toEqual(mobileData.hiraganaWords)
    expect(mobileRequests).toEqual(["/wordsets/manifest.json", manifest.datasets.en.mobile!.url])
    expect(mobileRequests).not.toContain(manifest.datasets.en.url)

    const desktopRequests: string[] = []
    const desktopResult = await downloadWordset(async input => {
      const url = String(input)
      desktopRequests.push(url)
      if (url.endsWith("manifest.json")) return json(manifest)
      if (url === manifest.datasets.en.url) return json(fullData)
      throw new Error(`Desktop requested unexpected URL: ${url}`)
    }, "en", { tier: "full" })
    expect(desktopRequests).toEqual(["/wordsets/manifest.json", manifest.datasets.en.url])
    expect(desktopResult).toEqual({ ...fullData, assetChecksum: manifest.datasets.en.checksum })
  })
})

describe("compact wordset codec", () => {
  test("round-trips hiragana, katakana, bothForms, optional fields, and type overrides losslessly", () => {
    const sample = {
      version: 3,
      hiraganaWords: [
        { kana: "あ", romaji: "a", type: "hiragana" as const, groups: ["h1"] },
        { kana: "みず", romaji: "mizu", type: "hiragana" as const, groups: ["h1", "h2"], meaning: "water", kanji: "水", length: 2 },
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
    expect(encoded.format).toBe(COMPACT_WORDSET_V2_FORMAT)
    expect(encoded.format).toBe(COMPACT_WORDSET_FORMAT)
    expect(validateWordset(encoded)).toEqual(sample)
  })

  test("regression: compact-v2 omits derivable groups, romaji, and duplicated bothForms while preserving overrides", () => {
    const sample = {
      version: 2,
      hiraganaWords: [
        { kana: "あ", romaji: "a", type: "hiragana" as const, groups: ["h1"], meaning: "a" },
        { kana: "いのなかのかわず、たいかいをしらず", romaji: "inonakanokawazuchitaikaiwoshirazu", type: "hiragana" as const, groups: deriveWordGroups("いのなかのかわず、たいかいをしらず"), meaning: "frog in a well" },
      ],
      katakanaWords: [
        { kana: "ア", romaji: "a", type: "katakana" as const, groups: ["k1"], meaning: "a" },
      ],
      bothForms: [
        { kana: "ア", romaji: "a", type: "katakana" as const, groups: ["k1"], meaning: "a" },
      ],
    }
    const encoded = encodeCompactWordset(sample)
    expect(encoded.format).toBe(COMPACT_WORDSET_V2_FORMAT)
    expect("groupTable" in encoded).toBe(false)
    expect(encoded.bothForms).toBeUndefined()
    expect(encoded.deriveBothForms).toBe(true)
    // Derivable entry has only [kana, meaning] — no romaji or groups in wire format
    expect(encoded.hiraganaWords[0]).toEqual(["あ", "a"])
    expect(encoded.katakanaWords[0]).toEqual(["ア", "a"])
    // Romaji mismatch stores explicit romaji override at index 3, still omitting groups
    expect(encoded.hiraganaWords[1]).toEqual([
      "いのなかのかわず、たいかいをしらず",
      "frog in a well",
      null,
      "inonakanokawazuchitaikaiwoshirazu",
    ])
    expect(decodeCompactWordset(encoded)).toEqual(sample)
  })

  test("compact-v1 payloads remain decodable for backward compatibility", () => {
    const v1Payload = {
      format: COMPACT_WORDSET_V1_FORMAT,
      version: 1,
      groupTable: ["h1", "k1"],
      hiraganaWords: [["あ", "a", [0], "a", "亜"]],
      katakanaWords: [["ア", "a", [1], "a"]],
      bothForms: [["ア", "a", [1], "a"]],
    }
    expect(validateWordset(v1Payload)).toEqual({
      version: 1,
      hiraganaWords: [{ kana: "あ", romaji: "a", type: "hiragana", groups: ["h1"], meaning: "a", kanji: "亜" }],
      katakanaWords: [{ kana: "ア", romaji: "a", type: "katakana", groups: ["k1"], meaning: "a" }],
      bothForms: [{ kana: "ア", romaji: "a", type: "katakana", groups: ["k1"], meaning: "a" }],
    })
  })

  test("compact-v2 reconstructs 100% of production English and Spanish datasets without derivable wire fields", async () => {
    for (const lang of ["en", "es"] as const) {
      const source = await Bun.file(`data/wordset-${lang}.json`).json()
      const encoded = encodeCompactWordset(source)
      expect(encoded.format).toBe(COMPACT_WORDSET_V2_FORMAT)
      expect("groupTable" in encoded).toBe(false)
      expect(encoded.bothForms).toBeUndefined()
      expect(encoded.deriveBothForms).toBe(true)
      // Verify no entry carries a groups override (tuple length never 6) or type override (never 5)
      let romajiOverrides = 0
      for (const tuple of [...encoded.hiraganaWords, ...encoded.katakanaWords]) {
        expect(tuple.length).toBeLessThanOrEqual(4)
        if (tuple.length === 4) romajiOverrides += 1
      }
      if (lang === "en") expect(romajiOverrides).toBe(47)
      else expect(romajiOverrides).toBe(0)

      const decoded = decodeCompactWordset(encoded)
      expect(decoded).toEqual(source)
    }
  })

  test("stratified mobile bundle respects cap, covers every character group and length range, and stays under 500 KB raw", async () => {
    const source = await Bun.file("data/wordset-en.json").json()
    const mobile = buildMobileWordset(source)
    expect(buildMobileWordset(source)).toEqual(mobile)
    expect(mobile.hiraganaWords.length + mobile.katakanaWords.length).toBeLessThanOrEqual(MOBILE_WORDSET_CAP)

    const sourceGroups = new Set<string>()
    for (const w of [...source.hiraganaWords, ...source.katakanaWords]) {
      for (const g of w.groups) sourceGroups.add(g)
    }
    const mobileGroups = new Set<string>()
    const lengthBuckets = new Set<string>()
    for (const w of [...mobile.hiraganaWords, ...mobile.katakanaWords]) {
      for (const g of w.groups) mobileGroups.add(g)
      const len = w.kana.length
      lengthBuckets.add(len <= 2 ? "1-2" : len <= 4 ? "3-4" : len <= 6 ? "5-6" : "7+")
    }
    for (const g of sourceGroups) {
      expect(mobileGroups.has(g)).toBe(true)
    }
    expect(lengthBuckets).toEqual(new Set(["1-2", "3-4", "5-6", "7+"]))

    const mobileBytes = Buffer.byteLength(JSON.stringify(encodeCompactWordset(mobile)), "utf8")
    expect(mobileBytes).toBeLessThan(500 * 1024)
  })

  test.each([
    ["v1 out-of-bounds group index", { format: COMPACT_WORDSET_V1_FORMAT, version: 1, groupTable: ["h1"], hiraganaWords: [["あ", "a", [1]]], katakanaWords: [] }],
    ["v1 invalid tuple arity", { format: COMPACT_WORDSET_V1_FORMAT, version: 1, groupTable: ["h1"], hiraganaWords: [["あ", "a"]], katakanaWords: [] }],
    ["v1 invalid type override flag", { format: COMPACT_WORDSET_V1_FORMAT, version: 1, groupTable: ["h1"], hiraganaWords: [["あ", "a", [0], null, null, 2]], katakanaWords: [] }],
    ["v1 invalid group table entry", { format: COMPACT_WORDSET_V1_FORMAT, version: 1, groupTable: [123], hiraganaWords: [], katakanaWords: [] }],
    ["v1 empty kana", { format: COMPACT_WORDSET_V1_FORMAT, version: 1, groupTable: ["h1"], hiraganaWords: [["", "a", [0]]], katakanaWords: [] }],
    ["v1 whitespace kana", { format: COMPACT_WORDSET_V1_FORMAT, version: 1, groupTable: ["h1"], hiraganaWords: [["   ", "a", [0]]], katakanaWords: [] }],
    ["v1 empty romaji for normal kana", { format: COMPACT_WORDSET_V1_FORMAT, version: 1, groupTable: ["h1"], hiraganaWords: [["あ", "", []]], katakanaWords: [] }],
    ["v1 empty romaji for special kana with non-empty groups", { format: COMPACT_WORDSET_V1_FORMAT, version: 1, groupTable: ["h1"], hiraganaWords: [["ー", "", [0]]], katakanaWords: [] }],
    ["v1 whitespace romaji for special kana", { format: COMPACT_WORDSET_V1_FORMAT, version: 1, groupTable: [], hiraganaWords: [["ー", " ", []]], katakanaWords: [] }],
    ["v1 non-string meaning", { format: COMPACT_WORDSET_V1_FORMAT, version: 1, groupTable: ["h1"], hiraganaWords: [["あ", "a", [0], 123]], katakanaWords: [] }],
    ["v1 non-string kanji", { format: COMPACT_WORDSET_V1_FORMAT, version: 1, groupTable: ["h1"], hiraganaWords: [["あ", "a", [0], null, 123]], katakanaWords: [] }],
    ["v1 invalid version zero", { format: COMPACT_WORDSET_V1_FORMAT, version: 0, groupTable: [], hiraganaWords: [], katakanaWords: [] }],
    ["v1 invalid version float", { format: COMPACT_WORDSET_V1_FORMAT, version: 1.5, groupTable: [], hiraganaWords: [], katakanaWords: [] }],
    ["v1 invalid bothForms", { format: COMPACT_WORDSET_V1_FORMAT, version: 1, groupTable: [], hiraganaWords: [], katakanaWords: [], bothForms: false }],
    ["v2 unexpected groupTable", { format: COMPACT_WORDSET_V2_FORMAT, version: 1, groupTable: ["h1"], hiraganaWords: [["あ"]], katakanaWords: [] }],
    ["v2 empty tuple", { format: COMPACT_WORDSET_V2_FORMAT, version: 1, hiraganaWords: [[]], katakanaWords: [] }],
    ["v2 invalid type override flag", { format: COMPACT_WORDSET_V2_FORMAT, version: 1, hiraganaWords: [["あ", null, null, null, 2]], katakanaWords: [] }],
    ["v2 invalid deriveBothForms", { format: COMPACT_WORDSET_V2_FORMAT, version: 1, deriveBothForms: false, hiraganaWords: [], katakanaWords: [] }],
    ["v2 empty kana", { format: COMPACT_WORDSET_V2_FORMAT, version: 1, hiraganaWords: [[""]], katakanaWords: [] }],
    ["v2 whitespace kana", { format: COMPACT_WORDSET_V2_FORMAT, version: 1, hiraganaWords: [["   "]], katakanaWords: [] }],
    ["v2 empty romaji for normal kana", { format: COMPACT_WORDSET_V2_FORMAT, version: 1, hiraganaWords: [["あ", null, null, ""]], katakanaWords: [] }],
    ["v2 empty romaji for special kana with non-empty groups", { format: COMPACT_WORDSET_V2_FORMAT, version: 1, hiraganaWords: [["ー", null, null, "", null, ["h1"]]], katakanaWords: [] }],
    ["v2 whitespace romaji for special kana", { format: COMPACT_WORDSET_V2_FORMAT, version: 1, hiraganaWords: [["ー", null, null, " "]], katakanaWords: [] }],
    ["v2 blank derived romaji for non-kana ASCII", { format: COMPACT_WORDSET_V2_FORMAT, version: 1, hiraganaWords: [["???"]], katakanaWords: [] }],
    ["v2 blank derived romaji for digits", { format: COMPACT_WORDSET_V2_FORMAT, version: 1, hiraganaWords: [["123"]], katakanaWords: [] }],
    ["v2 blank derived romaji for standalone sokuon", { format: COMPACT_WORDSET_V2_FORMAT, version: 1, hiraganaWords: [["っ"]], katakanaWords: [] }],
    ["v2 blank derived romaji for katakana sokuon", { format: COMPACT_WORDSET_V2_FORMAT, version: 1, hiraganaWords: [["ッ"]], katakanaWords: [] }],
    ["v2 blank derived romaji for repeated chouonpu", { format: COMPACT_WORDSET_V2_FORMAT, version: 1, hiraganaWords: [["ーー"]], katakanaWords: [] }],
    ["v2 blank derived romaji for sokuon followed by chouonpu", { format: COMPACT_WORDSET_V2_FORMAT, version: 1, hiraganaWords: [["っー"]], katakanaWords: [] }],
    ["v2 non-string meaning", { format: COMPACT_WORDSET_V2_FORMAT, version: 1, hiraganaWords: [["あ", 123]], katakanaWords: [] }],
    ["v2 non-string kanji", { format: COMPACT_WORDSET_V2_FORMAT, version: 1, hiraganaWords: [["あ", null, 123]], katakanaWords: [] }],
    ["v2 invalid version zero", { format: COMPACT_WORDSET_V2_FORMAT, version: 0, hiraganaWords: [], katakanaWords: [] }],
    ["v2 invalid bothForms", { format: COMPACT_WORDSET_V2_FORMAT, version: 1, hiraganaWords: [], katakanaWords: [], bothForms: false }],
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
    const expected = specialKana.map(kana => ({ kana, romaji: "", type: "hiragana" as const, groups: [] }))
    const compactV1 = {
      format: COMPACT_WORDSET_V1_FORMAT,
      version: 1,
      groupTable: [],
      hiraganaWords: specialKana.map(kana => [kana, "", []]),
      katakanaWords: [],
    }
    expect(validateWordset(compactV1).hiraganaWords).toEqual(expected)

    const compactV2 = {
      format: COMPACT_WORDSET_V2_FORMAT,
      version: 1,
      hiraganaWords: specialKana.map(kana => [kana]),
      katakanaWords: [],
    }
    expect(validateWordset(compactV2).hiraganaWords).toEqual(expected)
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
      expect(romajiTrims).toBe(0)
    } finally {
      trimSpy.mockRestore()
    }
  })

  test("regression: compact-v2 lazily derives and memoizes romaji, groups, and bothForms as enumerable properties", () => {
    const payload = {
      format: COMPACT_WORDSET_V2_FORMAT,
      version: 2,
      deriveBothForms: true as const,
      hiraganaWords: [
        ["あ", "a"] as [string, string],
        ["い", "i", null, "custom-i"] as [string, string, null, string],
        ["う", "u", null, null, null, ["custom-g"]] as [string, string, null, null, null, string[]],
      ],
      katakanaWords: [
        ["ア", "a"] as [string, string],
      ],
    }

    const decoded = decodeCompactWordset(payload)
    // Lazy getters are installed before first read
    expect(Object.getOwnPropertyDescriptor(decoded, "bothForms")?.get).toBeTypeOf("function")
    expect(Object.getOwnPropertyDescriptor(decoded, "bothForms")?.enumerable).toBe(true)

    const w0 = decoded.hiraganaWords[0]!
    expect(Object.getOwnPropertyDescriptor(w0, "romaji")?.get).toBeTypeOf("function")
    expect(Object.getOwnPropertyDescriptor(w0, "groups")?.get).toBeTypeOf("function")
    expect(Object.getOwnPropertyDescriptor(w0, "romaji")?.enumerable).toBe(true)
    expect(Object.getOwnPropertyDescriptor(w0, "groups")?.enumerable).toBe(true)

    // Explicit overrides are stored directly without getters
    const w1 = decoded.hiraganaWords[1]!
    expect(Object.getOwnPropertyDescriptor(w1, "romaji")?.get).toBeUndefined()
    expect(w1.romaji).toBe("custom-i")
    expect(Object.getOwnPropertyDescriptor(w1, "groups")?.get).toBeTypeOf("function")

    const w2 = decoded.hiraganaWords[2]!
    expect(Object.getOwnPropertyDescriptor(w2, "romaji")?.get).toBeTypeOf("function")
    expect(Object.getOwnPropertyDescriptor(w2, "groups")?.get).toBeUndefined()
    expect(w2.groups).toEqual(["custom-g"])

    // First read computes and memoizes as own data properties
    expect(w0.romaji).toBe("a")
    expect(Object.getOwnPropertyDescriptor(w0, "romaji")?.get).toBeUndefined()
    expect(Object.getOwnPropertyDescriptor(w0, "romaji")?.value).toBe("a")

    const firstGroups = w0.groups
    expect(firstGroups).toEqual(["h1"])
    expect(w0.groups).toBe(firstGroups)
    expect(Object.getOwnPropertyDescriptor(w0, "groups")?.get).toBeUndefined()

    const firstBoth = decoded.bothForms
    expect(firstBoth).toHaveLength(1)
    expect(firstBoth![0]!.kana).toBe("ア")
    expect(decoded.bothForms).toBe(firstBoth)
    expect(Object.getOwnPropertyDescriptor(decoded, "bothForms")?.get).toBeUndefined()

    // Spread and JSON.stringify produce plain equivalent objects
    const spread = { ...w0 }
    expect(spread).toEqual({ kana: "あ", romaji: "a", type: "hiragana", groups: ["h1"], meaning: "a" })
    expect(JSON.parse(JSON.stringify(w0))).toEqual(spread)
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
        expect(entry.mobile).toBeDefined()
        const mobileBytes = await readFile(path.join(directory, entry.mobile!.url.replace(/^\//, "")))
        expect(mobileBytes.length).toBe(entry.mobile!.bytes)
        expect(createHash("sha256").update(mobileBytes).digest("hex")).toBe(entry.mobile!.checksum)
        expect(validateWordset(JSON.parse(mobileBytes.toString("utf8")))).toEqual(data)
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
